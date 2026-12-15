import axios, {AxiosInstance} from 'axios';
import {CivilServiceClient} from 'client/civilServiceClient';
import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'common/models/claim';
import {CivilClaimResponse} from 'common/models/civilClaimResponse';
import {CaseEvent} from 'models/events/caseEvent';
import {PartyType} from 'common/models/partyType';
import {CaseRole} from 'form/models/caseRoles';
import {syncCaseReferenceCookie} from 'modules/cookie/caseReferenceCookie';
import civilClaim from '../../../utils/mocks/civilClaimResponseMock.json';

jest.mock('axios');
jest.mock('applicationinsights', () => ({defaultClient: {trackException: jest.fn()}}));
jest.mock('modules/cookie/caseReferenceCookie', () => ({syncCaseReferenceCookie: jest.fn()}));
jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isUserCaseRolesSessionCacheEnabled: jest.fn().mockResolvedValue(false),
}));

describe('CivilServiceClient response and request handling', () => {
  let client: CivilServiceClient;
  let req: AppRequest;
  const get = jest.fn();
  const post = jest.fn();
  const baseURL = 'http://civil-service';
  const upload = {
    fieldname: 'file',
    originalname: 'evidence.pdf',
    mimetype: 'application/pdf',
    buffer: new Uint8Array([0, 128, 255]).buffer,
    size: 3,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(axios.create).mockReturnValueOnce({get, post, defaults: {baseURL}} as unknown as AxiosInstance);
    client = new CivilServiceClient(baseURL);
    req = {
      params: {id: '42'},
      session: {user: {id: 'user-1', accessToken: 'token'}},
    } as unknown as AppRequest;
  });

  describe('case searches', () => {
    it('keeps CCD party fields in defendant search results', async () => {
      const applicant1 = {type: PartyType.INDIVIDUAL, individualFirstName: 'Jo', individualLastName: 'Jones'};
      post.mockResolvedValueOnce({data: {cases: [{id: '42', case_data: {applicant1}}]}});

      const [result] = await client.retrieveByDefendantId(req);

      expect(result).toBeInstanceOf(CivilClaimResponse);
      expect(result.id).toBe('42');
      expect(result.case_data).toBeInstanceOf(Claim);
      expect(result.case_data.applicant1).toEqual(applicant1);
    });

    it.each([
      {page: '2', expected: '2'},
      {page: 3, expected: '3'},
      {page: ['2', '3'], expected: '2,3'},
      {page: {page: '4'}, expected: '1'},
      {page: ['2', {page: '4'}], expected: '1'},
    ])('uses page $expected for claimantPage=$page', async ({page, expected}) => {
      Object.assign(req, {query: {claimantPage: page, defendantPage: '8'}});
      get.mockResolvedValueOnce({data: {claims: [], totalPages: 9}});

      await client.getClaimsForClaimant(req);

      expect(get).toHaveBeenCalledWith(`/cases/claimant/user-1?page=${expected}`, client.getConfig(req));
    });

    it('uses the first defendant page when its query parameter is absent', async () => {
      req.query = {claimantPage: '7'};
      get.mockResolvedValueOnce({data: {claims: [], totalPages: 1}});

      await client.getClaimsForDefendant(req);

      expect(get).toHaveBeenCalledWith('/cases/defendant/user-1?page=1', client.getConfig(req));
    });
  });

  describe('request caching', () => {
    it('shares pending claim lookups and allows a retry in the same request after rejection', async () => {
      const failure = new Error('Claim unavailable');
      get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: {case_data: {...civilClaim.case_data}, id: '42'}});
      jest.spyOn(client, 'getUserCaseRoles').mockResolvedValue(CaseRole.CLAIMANT);

      const first = client.retrieveClaimDetails('42', req);
      const second = client.retrieveClaimDetails('42', req);
      expect(get).toHaveBeenCalledTimes(1);
      await Promise.all([expect(first).rejects.toBe(failure), expect(second).rejects.toBe(failure)]);

      await expect(client.retrieveClaimDetails('42', req)).resolves.toMatchObject({id: '42'});
      expect(get).toHaveBeenCalledTimes(2);
      expect(req.session.caseReference).toBe('42');
      expect(syncCaseReferenceCookie).toHaveBeenCalledTimes(1);
      expect(syncCaseReferenceCookie).toHaveBeenCalledWith(req);
    });

    it('keeps the current case reference when the claim response has no ID', async () => {
      req.session.caseReference = 'previous';
      get.mockResolvedValueOnce({data: {case_data: {...civilClaim.case_data}}});
      jest.spyOn(client, 'getUserCaseRoles').mockResolvedValue(CaseRole.CLAIMANT);

      const claim = await client.retrieveClaimDetails('42', req);

      expect(claim.id).toBeUndefined();
      expect(req.session.caseReference).toBe('previous');
      expect(syncCaseReferenceCookie).not.toHaveBeenCalled();
    });

    it('retries a failed role lookup without resetting request locals', async () => {
      const failure = new Error('Role unavailable');
      get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});

      await expect(client.getUserCaseRoles('42', req)).rejects.toBe(failure);
      await expect(client.getUserCaseRoles('42', req)).resolves.toBe(CaseRole.CLAIMANT);
      expect(get).toHaveBeenCalledTimes(2);
    });
  });

  describe('fees and deadlines', () => {
    it('returns the hearing fee for the requested amount', async () => {
      const fee = {calculatedAmountInPence: '2700', code: 'FEE0440', version: '1'};
      get.mockResolvedValueOnce({data: fee});

      await expect(client.getHearingAmount(150, req)).resolves.toEqual(fee);
      expect(get).toHaveBeenCalledWith('/fees/hearing/150', client.getConfig(req));
    });

    it('preserves the fee code and version when the amount is absent', async () => {
      get.mockResolvedValueOnce({data: {code: 'FEE0440', version: 1}});
      await expect(client.getClaimFeeData(150, req)).resolves.toStrictEqual({
        code: 'FEE0440', version: 1, calculatedAmountInPence: undefined,
      });
    });

    it('does not treat a missing fee quote as a zero fee', async () => {
      jest.spyOn(client, 'getClaimFeeData').mockResolvedValue(undefined);
      await expect(client.getClaimAmountFee(150, req)).resolves.toBeNaN();
    });

    it('parses the agreed date and leaves an absent deadline unset', async () => {
      get.mockResolvedValueOnce({data: '2025-02-10'}).mockResolvedValueOnce({data: ''});

      await expect(client.getAgreedDeadlineResponseDate('42', req)).resolves.toEqual(new Date('2025-02-10T00:00:00Z'));
      await expect(client.getAgreedDeadlineResponseDate('42', req)).resolves.toBeUndefined();
    });
  });

  it('sends the original filename and all bytes of an ArrayBuffer upload', async () => {
    post.mockResolvedValueOnce({data: {documentName: upload.originalname}});

    await client.uploadDocument(req, upload);

    const form: FormData = post.mock.calls[0][1];
    const file = form.get('file') as File;
    expect(file.name).toBe(upload.originalname);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array(upload.buffer));
  });

  it('preserves a stream rejection with no error object or response to dispose', async () => {
    get.mockRejectedValueOnce(null);
    await expect(client.retrieveDocumentStream(req, 'doc')).rejects.toBeNull();
  });

  it('logs an invalid PIN as a warning and propagates the original failure', async () => {
    const logger = require('@hmcts/nodejs-logging').Logger.getLogger('civilServiceClient');
    const warn = jest.spyOn(logger, 'warn').mockImplementation();
    const failure = Object.assign(new Error('Invalid PIN'), {response: {status: 400}});
    post.mockRejectedValueOnce(failure);

    try {
      await expect(client.verifyPin(req, '1234', '42')).rejects.toBe(failure);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Pin verification failed for case reference 42'));
    } finally {
      warn.mockRestore();
    }
  });

  it('retains notifications clicked by someone else when session user details are missing', async () => {
    req.session.user = undefined;
    get.mockResolvedValueOnce({data: [{
      id: 'notice', timeToLive: 'Click', notificationAction: {createdBy: 'Jo Jones', actionPerformed: 'Click'},
    }]});

    const notifications = await client.retrieveNotification('42', 'claimant', req);

    expect(notifications.items).toMatchObject([{id: 'notice'}]);
  });

  it.each([
    {method: 'submitCancelUnissuedClaim', event: CaseEvent.CANCEL_UNISSUED_CLAIM},
    {method: 'submitEnterBreathingSpace', event: CaseEvent.ENTER_BREATHING_SPACE_SPEC},
    {method: 'submitLiftBreathingSpace', event: CaseEvent.LIFT_BREATHING_SPACE_SPEC},
  ] as const)('$method submits $event with the original case update', async ({method, event}) => {
    const claim = new Claim();
    const update = {issueDate: new Date('2025-02-10')};
    const submit = jest.spyOn(client, 'submitEvent').mockResolvedValue(claim);

    await expect(client[method]('42', update, req)).resolves.toBe(claim);
    expect(submit).toHaveBeenCalledWith(event, '42', update, req);
  });

  describe.each([
    {missing: 'session', session: undefined, cookieWrites: 0},
    {missing: 'user', session: {}, cookieWrites: 1},
  ])('missing $missing', ({session, cookieWrites}) => {
    beforeEach(() => {
      Object.assign(req, {session});
    });

    it('only syncs the returned case reference when a session exists', async () => {
      get.mockResolvedValueOnce({data: {id: '42', case_data: {...civilClaim.case_data}}})
        .mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});

      const claim = await client.retrieveClaimDetails('42', req);

      expect(claim.id).toBe('42');
      expect(claim.caseRole).toBe(CaseRole.CLAIMANT);
      expect(syncCaseReferenceCookie).toHaveBeenCalledTimes(cookieWrites);
    });

    it('rejects event submission before calling civil-service', async () => {
      await expect(client.submitDraftClaim({}, req)).rejects.toThrow('User id is undefined');
      expect(post).not.toHaveBeenCalled();
    });

    it('propagates authentication failures on defendant case searches', async () => {
      const failure = new Error('Unauthorised');
      get.mockRejectedValueOnce(failure);
      await expect(client.getClaimsForDefendant(req)).rejects.toBe(failure);
    });

    it('propagates authentication failures on document uploads', async () => {
      const failure = new Error('Unauthorised');
      post.mockRejectedValueOnce(failure);
      await expect(client.uploadDocument(req, upload)).rejects.toBe(failure);
    });

    it('propagates authentication failures when creating a dashboard', async () => {
      const failure = new Error('Unauthorised');
      post.mockRejectedValueOnce(failure);
      await expect(client.createDashboard(req)).rejects.toBe(failure);
    });
  });
});
