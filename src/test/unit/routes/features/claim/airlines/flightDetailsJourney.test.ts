import config from 'config';
import nock from 'nock';
import request from 'supertest';
import {app} from '../../../../../../main/app';
import {getUserDetails} from 'app/auth/user/oidc';
import {isDraftClaimDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {CALLBACK_URL, CLAIM_DEFENDANT_COMPANY_DETAILS_URL, DASHBOARD_URL, FLIGHT_DETAILS_URL, SIGN_IN_URL} from 'routes/urls';

jest.mock('config', () => {
  const settings = jest.requireActual<typeof config>('config');
  return {get: settings.get.bind(settings), has: settings.has.bind(settings)};
});
jest.mock('modules/utilityService', () => ({
  ...jest.requireActual('modules/utilityService'),
  getRedisStoreForSession: () => new (jest.requireActual('express-session').MemoryStore)(),
}));
jest.mock('app/auth/launchdarkly/launchDarklyClient');

const grant = {access_token: 'flight-token', id_token: config.get<string>('citizenRoleToken')};
const userId = getUserDetails(grant).id;
const tokenUrl = new URL(config.get<string>('services.idam.tokenURL'));
const provider = () => nock(config.get<string>('services.civilService.url'), {reqheaders: {authorization: 'Bearer flight-token'}});
const activeDraft = '/dashboard/draft-claims/active';
const draft = {draftId: 'draft-1', createdAt: new Date().toISOString(), payload: {}};
const form = {airline: 'My free-text airline', flightNumber: 'AB123', year: '2023', month: '9', day: '29'};

describe('flight details through the registered claim guard and error handler', () => {
  let browser: ReturnType<typeof request.agent>;
  const redis = app.locals.draftStoreClient;
  const seedRedisDraft = () => redis.set(userId, JSON.stringify({id: userId, case_data: {draftClaimCreatedAt: draft.createdAt}}));

  beforeEach(async () => {
    jest.mocked(isDraftClaimDatabaseEnabled).mockResolvedValue(true);
    await redis.del(userId, `draft-claim:${userId}`);
    nock(tokenUrl.origin).post(tokenUrl.pathname).reply(200, grant);
    browser = request.agent(app);
    await browser.get(CALLBACK_URL).query({code: 'flight-test'}).expect(302).expect('Location', DASHBOARD_URL);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    nock.cleanAll();
  });

  it('saves a valid POST after the guard reads the active draft, without fetching the cold airline list', async () => {
    const api = provider()
      .get(activeDraft).twice().reply(200, draft)
      .put('/dashboard/draft-claims/draft-1', body => body.payload.flightDetails.airline === form.airline).once().reply(200, draft);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send(form).expect(302).expect('Location', CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    api.done();
  });

  it('shares suggestions after active-draft reads and rechecks access when the same session later reads from Redis', async () => {
    const initial = provider()
      .get(activeDraft).twice().reply(200, draft)
      .get('/airlines').once().reply(200, [{airline: 'Example Air', epimsID: 'A1'}]);
    await browser.get(FLIGHT_DETAILS_URL).expect(200).expect(/Example Air/);
    initial.done();

    const refreshForm = provider().get(activeDraft).once().reply(200, draft);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send({}).expect(200).expect(/Example Air/);
    refreshForm.done();

    await seedRedisDraft();
    const original = await redis.get(userId);
    const rejected = provider().get('/airlines').once().reply(401);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send(form).expect(302).expect('Location', SIGN_IN_URL);
    expect(await redis.get(userId)).toBe(original);
    rejected.done();
  });

  it.each([0, 86400])('saves a Redis-only free-text POST after a successful GET with malformed suggestions (TTL %i)', async ttl => {
    const read = config.get;
    jest.spyOn(config, 'get').mockImplementation(key => key === 'caches.referenceData.airlinesTtlSeconds' ? ttl : read(key));
    await seedRedisDraft();
    const original = await redis.get(userId);
    const api = provider().get('/airlines').twice().reply(200, [{airline: 'Missing an ID'}]);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send({}).expect(502);
    expect(await redis.get(userId)).toBe(original);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send(form).expect(302).expect('Location', CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    expect(JSON.parse(await redis.get(userId)).case_data.flightDetails.airline).toBe(form.airline);
    api.done();
  });

  it.each([401, 403])('keeps the Redis draft untouched when Civil Service returns %i', async status => {
    await seedRedisDraft();
    const original = await redis.get(userId);
    const api = provider().get('/airlines').once().reply(status);
    const result = browser.post(FLIGHT_DETAILS_URL).type('form').send(form);
    if (status === 401) {
      await result.expect(302).expect('Location', SIGN_IN_URL);
    } else {
      await result.expect(403);
    }
    expect(await redis.get(userId)).toBe(original);
    api.done();
  });

  it('keeps the Redis draft untouched after a redirect or transport failure and allows a successful retry', async () => {
    await seedRedisDraft();
    const original = await redis.get(userId);
    const api = provider()
      .get('/airlines').reply(302, '', {Location: '/redirected-list'})
      .get('/airlines').replyWithError(new Error('Connection interrupted'))
      .get('/airlines').reply(204);
    for (const status of [502, 500]) {
      await browser.post(FLIGHT_DETAILS_URL).type('form').send(form).expect(status);
      expect(await redis.get(userId)).toBe(original);
    }
    await browser.post(FLIGHT_DETAILS_URL).type('form').send(form).expect(302).expect('Location', CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    expect(JSON.parse(await redis.get(userId)).case_data.flightDetails.airline).toBe(form.airline);
    api.done();
  });
});
