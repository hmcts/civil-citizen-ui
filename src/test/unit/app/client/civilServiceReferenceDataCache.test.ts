import axios, {AxiosInstance} from 'axios';
import {CivilServiceClient} from 'client/civilServiceClient';
import {ReferenceDataCache} from 'client/cache/referenceDataCache';
import {CIVIL_SERVICE_AIRLINES_URL, CIVIL_SERVICE_COURT_LOCATIONS} from 'client/civilServiceUrls';
import {AppRequest} from 'models/AppRequest';
import {CourtLocation} from 'models/courts/courtLocations';
import {hasAuthenticatedToken, recordAuthenticatedToken} from 'modules/oidc/requestAuthentication';
import config from 'config';
import {getActiveDraftFromDraftStoreDb} from 'modules/draft-store/draftStoreDbService';
import nock from 'nock';

jest.mock('axios');
jest.mock('config', () => {
  const settings = jest.requireActual<typeof config>('config');
  return {get: settings.get.bind(settings), has: settings.has.bind(settings)};
});
jest.mock('applicationinsights', () => ({}));
jest.mock('../../../../main/app/auth/launchdarkly/launchDarklyClient');

const request = (userId: string): AppRequest => ({
  session: {user: {id: userId, accessToken: userId}}, params: {},
} as unknown as AppRequest);
const courts = [{code: 'C1', label: 'Example Court'}];
const airlines = [{airline: 'Example Air', epimsID: 'A1'}, {airline: 'OTHER', epimsID: ''}];

describe('Civil Service reference data cache', () => {
  let providerNumber = 0;
  let baseUrl: string;
  let get: jest.Mock;
  let client: CivilServiceClient;
  let firstUser: AppRequest;
  let secondUser: AppRequest;

  const verifiedRequest = (userId: string): AppRequest => {
    const req = request(userId);
    recordAuthenticatedToken(req, req.session.user.accessToken, baseUrl);
    return req;
  };

  const setAirlinesTtl = (seconds: number) => {
    const read = config.get;
    jest.spyOn(config, 'get').mockImplementation(key => key === 'caches.referenceData.airlinesTtlSeconds' ? seconds : read(key));
  };

  beforeEach(() => {
    baseUrl = `https://provider-${++providerNumber}.example`;
    firstUser = verifiedRequest('first-user');
    secondUser = verifiedRequest('second-user');
    get = jest.fn();
    jest.mocked(axios.isAxiosError).mockImplementation(jest.requireActual<typeof axios>('axios').isAxiosError);
    jest.mocked(axios.create).mockReturnValue({get} as unknown as AxiosInstance);
    client = new CivilServiceClient(baseUrl);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    {missing: 'session', session: undefined},
    {missing: 'session user', session: {}},
  ])('cannot record or reuse authentication with a missing $missing', ({session}) => {
    const activeSession = firstUser.session;
    const req = {session} as AppRequest;
    recordAuthenticatedToken(req, activeSession.user.accessToken, baseUrl);
    req.session = activeSession;
    expect(hasAuthenticatedToken(req, baseUrl)).toBe(false);

    firstUser.session = session as AppRequest['session'];
    expect(hasAuthenticatedToken(firstUser, baseUrl)).toBe(false);
  });

  it('retries empty lists and reuses the first populated list with the default cache options', async () => {
    const cache = new ReferenceDataCache('caches.referenceData.courtLocationsTtlSeconds', court => court);
    const load = jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(courts);
    await expect(cache.getOrLoad(baseUrl, load, true)).resolves.toEqual([]);
    await expect(cache.getOrLoad(baseUrl, load, true)).resolves.toEqual(courts);
    await expect(cache.getOrLoad(baseUrl, load, true)).resolves.toEqual(courts);
    expect(load).toHaveBeenCalledTimes(2);
  });

  describe.each([
    {method: 'getCourtLocations' as const, url: CIVIL_SERVICE_COURT_LOCATIONS, data: courts},
    {method: 'getAirlines' as const, url: CIVIL_SERVICE_AIRLINES_URL, data: airlines},
  ])('$method', ({method, url, data}) => {
    it('shares one fetch across concurrent callers and reuses the result on later requests', async () => {
      get.mockResolvedValue({data});
      const secondClient = new CivilServiceClient(baseUrl);
      const [first, second] = await Promise.all([client[method](firstUser), secondClient[method](secondUser)]);
      expect(first).toEqual(data);
      expect(second).toEqual(data);
      expect(first[0]).not.toBe(second[0]);
      first.pop();
      expect(await client[method](secondUser)).toEqual(data);
      expect(get).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledWith(url, expect.objectContaining({
        headers: expect.objectContaining({Authorization: 'Bearer first-user'}),
      }));
    });

    it('retries after both a failed request and a successful empty response', async () => {
      const failure = new Error('Service unavailable');
      get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: []}).mockResolvedValue({data});
      await expect(client[method](firstUser)).rejects.toBe(failure);
      await expect(client[method](firstUser)).resolves.toEqual([]);
      await expect(client[method](firstUser)).resolves.toEqual(data);
      await expect(client[method](firstUser)).resolves.toEqual(data);
      expect(get).toHaveBeenCalledTimes(3);
    });

    it('rejects a list containing a malformed row for every caller and retries the next lookup', async () => {
      get.mockResolvedValueOnce({data: [...data, {}]}).mockResolvedValueOnce({data});
      const first = client[method](firstUser);
      const second = client[method](secondUser);
      await expect(first).rejects.toMatchObject({status: 502});
      await expect(second).rejects.toMatchObject({status: 502});
      await expect(client[method](secondUser)).resolves.toEqual(data);
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('shares only the reference fields and keeps its own snapshot of the upstream response', async () => {
      const rows = data.map(row => ({...row, sourceNote: 'first request'}));
      get.mockResolvedValue({data: rows});
      const first = await client[method](firstUser);
      expect(first).toEqual(data);
      Object.assign(rows[0], {label: 'Changed by transport', airline: 'Changed by transport'});
      Object.assign(first[0], {label: 'Changed by caller', airline: 'Changed by caller'});
      await expect(client[method](secondUser)).resolves.toEqual(data);
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('requires an unverified request to use its own token during a refresh and on a warm hit', async () => {
      const rejected = {status: 401};
      get.mockResolvedValueOnce({data}).mockRejectedValue(rejected);
      const unverified = request(firstUser.session.user.id);
      unverified.session = firstUser.session;
      const refresh = client[method](firstUser);
      await expect(client[method](unverified)).rejects.toBe(rejected);
      await expect(refresh).resolves.toEqual(data);
      await expect(client[method](unverified)).rejects.toBe(rejected);
      secondUser.session.user.accessToken = 'replacement-token';
      await expect(client[method](secondUser)).rejects.toBe(rejected);
      expect(get).toHaveBeenCalledTimes(4);
    });
  });

  it.each([0, 86400])('accepts OTHER without an ID with an airline TTL of %i', async ttl => {
    setAirlinesTtl(ttl);
    get.mockResolvedValue({data: [airlines[0], {airline: 'OTHER'}]});
    await expect(client.getAirlines(firstUser)).resolves.toEqual(airlines);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(ttl ? 1 : 2);
  });

  it.each([
    {data: [airlines[0], {airline: 'Example Air'}]},
    {data: [airlines[0], {airline: 'OTHER', epimsID: null}]},
    {data: [{airline: '', epimsID: '123'}]},
    {data: [{airline: ' ', epimsID: '123'}]},
  ])('rejects a malformed airline list and retries after %j', async response => {
    get.mockResolvedValueOnce(response).mockResolvedValueOnce({data: airlines});
    await expect(client.getAirlines(firstUser)).rejects.toMatchObject({status: 502});
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    await expect(client.getAirlines(firstUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('fetches again after an OTHER-only airline list and caches the recovered list', async () => {
    get.mockResolvedValueOnce({data: [{airline: 'OTHER'}]}).mockResolvedValueOnce({data: airlines});
    await expect(client.getAirlines(firstUser)).resolves.toEqual([{airline: 'OTHER', epimsID: ''}]);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    await expect(client.getAirlines(firstUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each([{code: ' ', label: 'Example Court'}, {code: 'C1', label: ' '}])('retries after an unusable court option %j', async row => {
    get.mockResolvedValueOnce({data: [row]}).mockResolvedValueOnce({data: courts});
    await expect(client.getCourtLocations(firstUser)).rejects.toMatchObject({status: 502});
    await expect(client.getCourtLocations(secondUser)).resolves.toEqual(courts);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('reuses the flight draft lookup for two citizens, but checks Redis-only requests with Civil Service', async () => {
    const draftGet = jest.mocked(axios.get);
    draftGet.mockClear().mockResolvedValue({status: 200, data: {draftId: 'draft', payload: {}}});
    const flightClient = new CivilServiceClient(config.get<string>('services.civilService.url'));
    get.mockResolvedValueOnce({data: airlines}).mockRejectedValueOnce({status: 401});
    for (const id of ['first-citizen', 'second-citizen']) {
      const req = request(id);
      await getActiveDraftFromDraftStoreDb(req);
      await expect(flightClient.getAirlines(req)).resolves.toEqual(airlines);
      expect(draftGet).toHaveBeenLastCalledWith(expect.stringContaining('/dashboard/draft-claims/active'),
        expect.objectContaining({headers: expect.objectContaining({Authorization: `Bearer ${id}`})}));
    }
    expect(draftGet).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(1);
    await expect(flightClient.getAirlines(request('redis-only'))).rejects.toMatchObject({status: 401});
    expect(get).toHaveBeenLastCalledWith(CIVIL_SERVICE_AIRLINES_URL,
      expect.objectContaining({headers: expect.objectContaining({Authorization: 'Bearer redis-only'})}));
  });

  it('retries a shared empty court result using the waiting caller’s token and caches its success', async () => {
    get.mockResolvedValueOnce({data: []}).mockResolvedValueOnce({data: courts});
    const first = client.getCourtLocations(firstUser);
    const second = client.getCourtLocations(secondUser);
    await expect(first).resolves.toEqual([]);
    await expect(second).resolves.toEqual(courts);
    expect(get).toHaveBeenLastCalledWith(CIVIL_SERVICE_COURT_LOCATIONS, expect.objectContaining({
      headers: expect.objectContaining({Authorization: 'Bearer second-user'}),
    }));
    await expect(client.getCourtLocations(verifiedRequest('third-user'))).resolves.toEqual(courts);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('bounds retries on empty court results and allows concurrent callers to share an empty airline result', async () => {
    get.mockResolvedValue({data: []});
    await expect(Promise.all([client.getCourtLocations(firstUser), client.getCourtLocations(secondUser)])).resolves.toEqual([[], []]);
    expect(get).toHaveBeenCalledTimes(2);
    await expect(Promise.all([client.getAirlines(firstUser), client.getAirlines(secondUser)])).resolves.toEqual([[], []]);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('reads UTF-8 JSON and recovers from an unexpected body on a binary-configured Axios client', async () => {
    const realAxios = jest.requireActual<typeof axios>('axios');
    jest.mocked(axios.create).mockImplementationOnce(realAxios.create);
    const documentClient = new CivilServiceClient(baseUrl, true);
    documentClient.client.defaults.proxy = false;
    const list = [{airline: 'Aerolíneas Argentinas', epimsID: 'A1'}];
    const provider = nock(baseUrl)
      .get(CIVIL_SERVICE_AIRLINES_URL).reply(200, {message: 'Reference data unavailable'})
      .get(CIVIL_SERVICE_AIRLINES_URL).reply(200, [null])
      .get(CIVIL_SERVICE_AIRLINES_URL).reply(200, list);
    await expect(documentClient.getAirlines(firstUser)).rejects.toMatchObject({status: 502});
    await expect(documentClient.getAirlines(secondUser)).rejects.toMatchObject({status: 502});
    await expect(documentClient.getAirlines(secondUser)).resolves.toEqual(list);
    await expect(client.getAirlines(firstUser)).resolves.toEqual(list);
    expect(get).not.toHaveBeenCalled();
    provider.done();
    expect(documentClient.client.defaults.responseType).toBe('arraybuffer');
    expect(documentClient.client.defaults.responseEncoding).toBe('binary');
  });

  it.each([
    {method: 'getCourtLocations' as const, path: CIVIL_SERVICE_COURT_LOCATIONS, data: courts},
    {method: 'getAirlines' as const, path: CIVIL_SERVICE_AIRLINES_URL, data: airlines},
  ])('rejects a redirected $method refresh and retries the original provider', async ({method, path, data}) => {
    const realAxios = jest.requireActual<typeof axios>('axios');
    jest.mocked(axios.create).mockImplementationOnce(realAxios.create);
    const httpClient = new CivilServiceClient(baseUrl);
    httpClient.client.defaults.proxy = false;
    const target = nock('https://other.example').get(path).reply(200, data);
    const source = nock(baseUrl)
      .get(path).reply(302, '', {Location: `https://other.example${path}`})
      .get(path).reply(200, data);
    await expect(httpClient[method](firstUser)).rejects.toMatchObject({status: 502});
    await expect(httpClient[method](secondUser)).resolves.toEqual(data);
    await expect(httpClient[method](firstUser)).resolves.toEqual(data);
    expect(target.isDone()).toBe(false);
    source.done();
    nock.cleanAll();
  });

  it('returns a redirected case to its caller without granting access to a warm court list', async () => {
    const realAxios = jest.requireActual<typeof axios>('axios');
    jest.mocked(axios.create).mockImplementationOnce(realAxios.create);
    const httpClient = new CivilServiceClient(baseUrl);
    httpClient.client.defaults.proxy = false;
    const req = request('case-user');
    const source = nock(baseUrl)
      .get(CIVIL_SERVICE_COURT_LOCATIONS).reply(200, courts)
      .get('/cases/123').reply(302, '', {Location: 'https://other.example/case'})
      .get('/cases/123/userCaseRoles').reply(200, [])
      .get(CIVIL_SERVICE_COURT_LOCATIONS).matchHeader('Authorization', 'Bearer case-user').reply(401);
    const target = nock('https://other.example').get('/case').reply(200, {id: '123', case_data: {}});
    await httpClient.getCourtLocations(firstUser);
    await expect(httpClient.retrieveClaimDetails('123', req)).resolves.toMatchObject({id: '123'});
    await expect(httpClient.getCourtLocations(req)).rejects.toMatchObject({response: {status: 401}});
    source.done();
    target.done();
  });

  it('returns a redirected active draft without authenticating the request for Civil Service', async () => {
    const realAxios = jest.requireActual<typeof axios>('axios');
    jest.mocked(axios.get).mockImplementationOnce((url, options) => realAxios.get(url, {...options, proxy: false}));
    const req = request('draft-user');
    const draftUrl = config.get<string>('services.civilService.url');
    const draft = {draftId: 'draft', payload: {}};
    const source = nock(draftUrl).get('/dashboard/draft-claims/active').reply(307, '', {Location: 'https://other.example/draft'});
    const target = nock('https://other.example').get('/draft').reply(200, draft);
    await expect(getActiveDraftFromDraftStoreDb(req)).resolves.toMatchObject({rawResponse: draft});
    expect(hasAuthenticatedToken(req, draftUrl)).toBe(false);
    source.done();
    target.done();
  });

  it.each([
    {status: 200, data: {payload: {}}},
    {status: 200, data: {draftId: 'draft', payload: []}},
    {status: 204, data: ''},
  ])('requires an active draft from the provider before sharing suggestions (%j)', async response => {
    jest.mocked(axios.get).mockResolvedValueOnce(response);
    const req = request('draft-user');
    await getActiveDraftFromDraftStoreDb(req);
    expect(hasAuthenticatedToken(req, config.get<string>('services.civilService.url'))).toBe(false);
  });

  it('refreshes courts after one hour and airlines after one day, independently', async () => {
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const changedCourts = [{code: 'C2', label: 'New Court'}];
    const changedAirlines = [{airline: 'New Airline', epimsID: 'A2'}];
    get.mockResolvedValueOnce({data: courts}).mockResolvedValueOnce({data: airlines})
      .mockResolvedValueOnce({data: changedCourts}).mockResolvedValueOnce({data: changedAirlines});
    await client.getCourtLocations(firstUser);
    await client.getAirlines(firstUser);

    const hour = 60 * 60 * 1000;
    clock.mockReturnValue(start + hour - 1);
    expect((await client.getCourtLocations(secondUser))[0]).toBeInstanceOf(CourtLocation);
    clock.mockReturnValue(start + hour + 1);
    await expect(client.getCourtLocations(secondUser)).resolves.toEqual(changedCourts);
    clock.mockReturnValue(start + 24 * hour - 1);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    clock.mockReturnValue(start + 24 * hour + 1);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(changedAirlines);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('keeps data from different Civil Service URLs separate', async () => {
    const otherAirlines = [{airline: 'Other Airline', epimsID: 'B1'}];
    get.mockResolvedValueOnce({data: airlines}).mockResolvedValueOnce({data: otherAirlines});
    await client.getAirlines(firstUser);
    const otherUrl = 'https://other-provider.example';
    const otherProvider = new CivilServiceClient(otherUrl);
    const otherUser = request('other-user');
    recordAuthenticatedToken(otherUser, otherUser.session.user.accessToken, otherUrl);
    await expect(otherProvider.getAirlines(otherUser)).resolves.toEqual(otherAirlines);
    get.mockRejectedValueOnce({status: 403});
    await expect(otherProvider.getAirlines(firstUser)).rejects.toMatchObject({status: 403});
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('uses the authenticated request path when the session has no access token, even on a cache hit', async () => {
    const failure = {status: 401};
    get.mockResolvedValueOnce({data: airlines}).mockRejectedValueOnce(failure);
    await client.getAirlines(firstUser);
    await expect(client.getAirlines(request(''))).rejects.toBe(failure);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('releases a stalled refresh at the request deadline and allows the next request to retry', async () => {
    const deadline = new AbortController();
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
    const cancelled = new Error('Request cancelled');
    get.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(cancelled), {once: true});
    })).mockResolvedValueOnce({data: courts});
    const first = client.getCourtLocations(firstUser);
    const second = client.getCourtLocations(secondUser);
    expect(timeout).toHaveBeenCalledWith(config.get<number>('timeout'));
    deadline.abort();
    await expect(first).rejects.toBe(cancelled);
    await expect(second).rejects.toMatchObject({status: 500});
    await expect(client.getCourtLocations(firstUser)).resolves.toEqual(courts);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[1][1].signal.aborted).toBe(false);
  });

  it('preserves the upstream status without sharing another caller’s request details', async () => {
    const failure = {isAxiosError: true, response: {status: 503}, config: {headers: {Authorization: 'Bearer first-user'}}};
    get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: airlines});
    const first = client.getAirlines(firstUser);
    const second = client.getAirlines(secondUser);
    await expect(first).rejects.toBe(failure);
    await expect(second).rejects.toMatchObject({status: 503});
    await expect(second).rejects.not.toHaveProperty('config');
    await expect(second).rejects.not.toHaveProperty('response');
    expect(get).toHaveBeenCalledTimes(1);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
  });

  it('lets one shared list be disabled while the other still uses the cache', async () => {
    setAirlinesTtl(0);
    get.mockResolvedValueOnce({data: courts}).mockResolvedValue({data: airlines});
    await client.getCourtLocations(firstUser);
    await client.getAirlines(firstUser);
    await client.getAirlines(secondUser);
    await expect(client.getCourtLocations(secondUser)).resolves.toEqual(courts);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('lets each waiting caller retry after an authentication failure even if another retry is still pending', async () => {
    const failure = {status: 401};
    const laterAirlines = [{airline: 'Other Airline', epimsID: 'A2'}];
    let finishSecond: () => void;
    get.mockRejectedValueOnce(failure)
      .mockImplementationOnce(() => new Promise(resolve => {
        finishSecond = () => resolve({data: laterAirlines});
      }))
      .mockResolvedValueOnce({data: airlines});
    const first = client.getAirlines(firstUser);
    const second = client.getAirlines(secondUser);
    const third = client.getAirlines(verifiedRequest('third-user'));
    await expect(first).rejects.toBe(failure);
    expect(get).toHaveBeenCalledTimes(3);
    await expect(third).resolves.toEqual(airlines);
    finishSecond();
    await expect(second).resolves.toEqual(laterAirlines);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(3);
    get.mockRejectedValueOnce(failure);
    await expect(client.getAirlines(firstUser)).rejects.toBe(failure);
  });

  it('shares a pending authenticated retry with callers arriving during recovery', async () => {
    const failure = {status: 401};
    let finishRetry: () => void;
    get.mockRejectedValueOnce(failure).mockImplementationOnce(() => new Promise(resolve => {
      finishRetry = () => resolve({data: airlines});
    })).mockResolvedValue({data: airlines});
    const first = client.getAirlines(firstUser);
    const retry = client.getAirlines(secondUser);
    await expect(first).rejects.toBe(failure);
    const arriving = client.getAirlines(verifiedRequest('third-user'));
    finishRetry();
    await expect(Promise.all([retry, arriving])).resolves.toEqual([airlines, airlines]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('preserves a successful refresh when a caller waiting on another retry needs its own credentials', async () => {
    const failure = {status: 401};
    const laterAirlines = [{airline: 'Other Airline', epimsID: 'A2'}];
    let rejectRetry: () => void;
    let finishRetry: () => void;
    get.mockRejectedValueOnce(failure)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => {
        rejectRetry = () => reject(failure);
      }))
      .mockImplementationOnce(() => new Promise(resolve => {
        finishRetry = () => resolve({data: airlines});
      }))
      .mockResolvedValueOnce({data: laterAirlines});

    const first = client.getAirlines(firstUser);
    const unsuccessfulRetry = client.getAirlines(secondUser);
    const successfulRetry = client.getAirlines(verifiedRequest('third-user'));
    await expect(first).rejects.toBe(failure);
    const arriving = client.getAirlines(verifiedRequest('fourth-user'));
    finishRetry();
    await expect(successfulRetry).resolves.toEqual(airlines);
    rejectRetry();
    await expect(unsuccessfulRetry).rejects.toBe(failure);
    await expect(arriving).resolves.toEqual(laterAirlines);
    expect(get).toHaveBeenLastCalledWith(CIVIL_SERVICE_AIRLINES_URL, expect.objectContaining({
      headers: expect.objectContaining({Authorization: 'Bearer fourth-user'}),
    }));
    await expect(client.getAirlines(verifiedRequest('fifth-user'))).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('does not repopulate an expired entry with a late response from the previous refresh', async () => {
    const ttlMs = config.get<number>('caches.referenceData.airlinesTtlSeconds') * 1000;
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const failure = {status: 403};
    const oldAirlines = [{airline: 'Old Airline', epimsID: 'A0'}];
    const newAirlines = [{airline: 'New Airline', epimsID: 'A2'}];
    let finishSlowRetry: () => void;
    get.mockRejectedValueOnce(failure)
      .mockImplementationOnce(() => new Promise(resolve => {
        finishSlowRetry = () => resolve({data: oldAirlines});
      }))
      .mockResolvedValueOnce({data: airlines})
      .mockResolvedValueOnce({data: newAirlines});
    const first = client.getAirlines(firstUser);
    const slow = client.getAirlines(secondUser);
    const fast = client.getAirlines(verifiedRequest('third-user'));
    await expect(first).rejects.toBe(failure);
    await expect(fast).resolves.toEqual(airlines);
    clock.mockReturnValue(start + ttlMs + 1);
    finishSlowRetry();
    await expect(slow).resolves.toEqual(oldAirlines);
    await expect(client.getAirlines(secondUser)).resolves.toEqual(newAirlines);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it.each([401, 403])('retries with the waiting user credentials if the first fetch returns %i', async status => {
    const failure = {status};
    get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: airlines});
    const first = client.getAirlines(firstUser);
    const second = client.getAirlines(secondUser);
    await expect(first).rejects.toBe(failure);
    await expect(second).resolves.toEqual(airlines);
    expect(get).toHaveBeenLastCalledWith(CIVIL_SERVICE_AIRLINES_URL, expect.objectContaining({
      headers: expect.objectContaining({Authorization: 'Bearer second-user'}),
    }));
    await expect(client.getAirlines(secondUser)).resolves.toEqual(airlines);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
