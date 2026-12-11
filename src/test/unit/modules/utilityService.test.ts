import {
  getClaimBusinessProcess,
  getClaimById,
  getClaimantResponseClaimById,
  getDashboardClaimById,
  refreshDraftStoreClaimFrom,
} from 'modules/utilityService';
import {CivilServiceClient} from 'client/civilServiceClient';
import {Claim} from 'models/claim';
import {BusinessProcess} from 'models/businessProcess';
import {AppRequest, AppSession} from 'models/AppRequest';
import {Party} from 'models/party';
import {
  generateRedisKey,
  getCaseDataFromStore,
  getDraftClaimFromStore,
  saveDraftClaim,
} from 'modules/draft-store/draftStoreService';
import {syncCaseReferenceCookie} from 'modules/cookie/caseReferenceCookie';
import {ClaimantResponse} from 'models/claimantResponse';
import {GeneralApplication} from 'models/generalApplication/GeneralApplication';
import {ApplicationType, ApplicationTypeOption} from 'models/generalApplication/applicationType';
import {isDraftClaimantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {getClaimantResponseDraft} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';

jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(),
  getCaseDataFromStore: jest.fn(),
  saveDraftClaim: jest.fn(),
  deleteDraftClaimFromStore: jest.fn(),
  getClaimById: jest.fn(),
  getDraftClaimFromStore: jest.fn(),
}));

jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isDraftClaimantResponseDatabaseEnabled: jest.fn().mockResolvedValue(false),
}));

jest.mock('modules/draft-store/claimantResponse/claimantResponseDraftStoreService', () => ({
  getClaimantResponseDraft: jest.fn(),
  claimFromDraftResult: (raw: {payload?: Record<string, unknown>}) => {
    const {Claim: ClaimModel} = require('models/claim');
    return Object.assign(new ClaimModel(), raw.payload ?? {});
  },
}));

jest.mock('modules/cookie/caseReferenceCookie', () => ({
  syncCaseReferenceCookie: jest.fn(),
}));

describe('Utility service', () => {
  describe('getClaimBusinessProcess', () => {
    const mockRequest = { params: { id: '12345' } } as unknown as AppRequest;

    it('should return business process', async () => {
      //Given
      const claim = new Claim();
      claim.id = '1234';
      const businessProcess = new BusinessProcess();
      const FINISHED = 'FINISHED';
      const CREATE_CLAIM_SPEC = 'CREATE_CLAIM_SPEC';
      businessProcess.status = FINISHED;
      businessProcess.camundaEvent = CREATE_CLAIM_SPEC;
      claim.businessProcess = businessProcess;

      jest
        .spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails')
        .mockResolvedValueOnce(claim);
      //when
      const results = await getClaimBusinessProcess(claim.id, mockRequest);
      //Then
      expect(results.status).toEqual(FINISHED);
      expect(results.camundaEvent).toEqual(CREATE_CLAIM_SPEC);
    });

    it('should throw Error if case not found', async () => {
      //Given
      jest
        .spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails')
        .mockResolvedValueOnce(undefined);
      try {
        //when
        await getClaimBusinessProcess('1234', mockRequest);
      } catch (error) {
        //Then
        expect(error.message).toEqual('Case not found...');
      }
    });
  });

  describe('getClaimById', () => {
    const getCaseDataFromStoreMock = getCaseDataFromStore as jest.Mock;
    const syncCaseReferenceCookieMock = syncCaseReferenceCookie as jest.Mock;

    const createSession = (overrides: Partial<AppSession> = {}): AppSession => ({
      user: {
        accessToken: '',
        id: 'user-123',
        email: '',
        givenName: '',
        familyName: '',
        roles: [],
      },
      lang: undefined,
      previousUrl: '',
      claimId: '',
      taskLists: [],
      assignClaimURL: '',
      claimIssueTasklist: false,
      firstContact: {},
      fileUpload: '',
      issuedAt: 0,
      dashboard: {taskIdHearingUploadDocuments: ''},
      qmShareConfirmed: false,
      ...overrides,
    }) as AppSession;

    const createRequest = (sessionOverrides: Partial<AppSession> = {}): AppRequest => ({
      session: createSession(sessionOverrides),
    } as unknown as AppRequest);

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('stores case reference on the session and syncs cookie when claim has an id', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.id = '1645882162449409';
      getCaseDataFromStoreMock.mockResolvedValueOnce(claim);
      const request = createRequest({caseReference: 'existing'});

      const result = await getClaimById('1645882162449409', request);

      expect(result).toBe(claim);
      expect(request.session.caseReference).toBe('1645882162449409');
      expect(syncCaseReferenceCookieMock).toHaveBeenCalledWith(request);
    });

    it('clears case reference from the session and syncs cookie when claim has no id', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      getCaseDataFromStoreMock.mockResolvedValueOnce(claim);
      const request = createRequest({caseReference: 'existing-reference'});

      const result = await getClaimById('draft-claim-id', request);

      expect(result).toBe(claim);
      expect(request.session.caseReference).toBeUndefined();
      expect(syncCaseReferenceCookieMock).toHaveBeenCalledWith(request);
    });
  });

  describe('getClaimantResponseClaimById', () => {
    const request = {
      params: { id: '1645882162449409' },
      session: { user: { id: 'user-123' } },
    } as unknown as AppRequest;

    beforeEach(() => {
      jest.clearAllMocks();
      (generateRedisKey as jest.Mock).mockReturnValue(`${request.params.id}user-123`);
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(false);
    });

    it('overlays the durable claimant response onto the journey cache claim when the flag is on', async () => {
      const journeyClaim = new Claim();
      journeyClaim.applicant1 = {} as Claim['applicant1'];
      journeyClaim.submittedDate = new Date('2024-06-01');
      const durableResponse = new ClaimantResponse();
      durableResponse.intentionToProceed = { option: 'yes' } as ClaimantResponse['intentionToProceed'];

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(journeyClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue({
        rawResponse: {payload: {claimantResponse: durableResponse}},
      });

      const result = await getClaimantResponseClaimById(request.params.id, request, true);

      expect(result.submittedDate).toBe(journeyClaim.submittedDate);
      expect(result.claimantResponse).toBe(durableResponse);
    });

    it('keeps the civil service claimant response when the durable draft is missing', async () => {
      const journeyClaim = new Claim();
      journeyClaim.applicant1 = {} as Claim['applicant1'];
      journeyClaim.claimantResponse = new ClaimantResponse();
      const ccdClaim = new Claim();
      ccdClaim.applicant1 = journeyClaim.applicant1;

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValue(journeyClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue(null);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(ccdClaim);

      const result = await getClaimantResponseClaimById(request.params.id, request, true);

      expect(result.claimantResponse).toBeUndefined();
      expect(result.applicant1).toBe(journeyClaim.applicant1);
    });
  });

  describe('getDashboardClaimById', () => {
    const request = {
      params: { id: '1645882162449409' },
      session: { user: { id: 'user-123' } },
    } as unknown as AppRequest;

    beforeEach(() => {
      jest.clearAllMocks();
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockReset();
      (generateRedisKey as jest.Mock).mockReturnValue(`${request.params.id}user-123`);
      (getCaseDataFromStore as jest.Mock).mockResolvedValue(new Claim());
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(false);
    });

    it('should sync latest claim from civil service and preserve claimant response from cache', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.claimantResponse = new ClaimantResponse();
      const latestClaim = new Claim();
      latestClaim.id = '1645882162449409';

      (getCaseDataFromStore as jest.Mock).mockResolvedValue(cachedClaim);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.id).toBe(latestClaim.id);
      expect(result.claimantResponse).toBe(cachedClaim.claimantResponse);
      expect(saveDraftClaim as jest.Mock).toHaveBeenCalled();
    });

    it('should preserve an in-progress general application draft from cache', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.generalApplication = new GeneralApplication(new ApplicationType(ApplicationTypeOption.STAY_THE_CLAIM));
      const latestClaim = { id: '1645882162449409' } as Claim;

      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(cachedClaim);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.generalApplication).toBe(cachedClaim.generalApplication);
    });

    it('overlays claimant response from the durable draft when the flag is on', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.claimantResponse = new ClaimantResponse();
      cachedClaim.generalApplication = new GeneralApplication(new ApplicationType(ApplicationTypeOption.STAY_THE_CLAIM));
      const latestClaim = {id: '1645882162449409'} as Claim;
      const durableResponse = new ClaimantResponse();

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(cachedClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue({
        rawResponse: {payload: {claimantResponse: durableResponse}},
      });
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.claimantResponse).toBe(durableResponse);
      expect(result.generalApplication).toBe(cachedClaim.generalApplication);
      const savedClaim = (saveDraftClaim as jest.Mock).mock.calls.at(-1)[1] as Claim;
      expect(savedClaim.claimantResponse).toBeUndefined();
      expect(savedClaim.generalApplication).toBe(cachedClaim.generalApplication);
    });

    it('keeps an unmigrated redis claimant response in the journey cache', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      const latestClaim = {id: '1645882162449409'} as Claim;
      const redisResponse = new ClaimantResponse();
      redisResponse.intentionToProceed = {option: 'yes'} as ClaimantResponse['intentionToProceed'];

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(cachedClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue({
        fromRedis: true,
        rawResponse: {payload: {claimantResponse: redisResponse}},
      });
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.claimantResponse).toBe(redisResponse);
      const savedClaim = (saveDraftClaim as jest.Mock).mock.calls.at(-1)[1] as Claim;
      expect(savedClaim.claimantResponse).toBe(redisResponse);
    });

    it('does not overlay an expired or missing claimant response draft', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.claimantResponse = new ClaimantResponse();
      const ccdResponse = new ClaimantResponse();
      const latestClaim = new Claim();
      latestClaim.id = '1645882162449409';
      latestClaim.claimantResponse = ccdResponse;

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValue(cachedClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue(null);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.claimantResponse).toBe(ccdResponse);
    });

    it('does not resume a cached claimant response when the durable draft and civil service response are missing', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.claimantResponse = new ClaimantResponse();
      const latestClaim = new Claim();
      latestClaim.id = '1645882162449409';
      latestClaim.applicant1 = cachedClaim.applicant1;

      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getCaseDataFromStore as jest.Mock).mockResolvedValue(cachedClaim);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue(null);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result.claimantResponse).toBeUndefined();
      const savedClaim = (saveDraftClaim as jest.Mock).mock.calls.at(-1)[1] as Claim;
      expect(savedClaim.claimantResponse).toBeUndefined();
    });

    it('should throw an error if the claim does not exist in civil service', async () => {
      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(new Claim());
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(null as unknown as Claim);

      await expect(getDashboardClaimById(request.params.id, request, true)).rejects.toThrow('Case not found...');
    });
  });

  describe('refreshDraftStoreClaimFrom', () => {
    let req: AppRequest;

    const createSession = (overrides: Partial<AppSession> = {}): AppSession => ({
      user: {
        accessToken: '',
        id: 'user-123',
        email: '',
        givenName: '',
        familyName: '',
        roles: [],
      },
      lang: undefined,
      previousUrl: '',
      claimId: '',
      taskLists: [],
      assignClaimURL: '',
      claimIssueTasklist: false,
      firstContact: {},
      fileUpload: '',
      issuedAt: 0,
      dashboard: {taskIdHearingUploadDocuments: ''},
      qmShareConfirmed: false,
      ...overrides,
    }) as AppSession;

    const getDraftClaimFromStoreMock = getDraftClaimFromStore as jest.Mock;
    const oldClaim = new Claim();
    oldClaim.claimantResponse = new ClaimantResponse();
    getDraftClaimFromStoreMock.mockResolvedValueOnce(oldClaim);

    const createRequest = (sessionOverrides: Partial<AppSession> = {}): AppRequest => ({
      session: createSession(sessionOverrides),
    } as unknown as AppRequest);

    beforeEach(() => {
      req = createRequest({caseReference: undefined, user: { id: 'user-123' } as unknown as AppSession['user']});
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(false);
    });

    it('should successfully refresh a draft store claim', async () => {
      const claim = {
        isClaimantIntentionPending: jest.fn().mockReturnValue(false),
        id: '1645882162449409',
      } as unknown as Claim;
      jest
        .spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails')
        .mockResolvedValueOnce(claim);

      const result = await refreshDraftStoreClaimFrom(req);

      expect(result).toBe(claim);
      expect(req.session.caseReference).toBe('1645882162449409');

    });

    it('should preserve an in-progress general application draft when refreshing from CCD', async () => {
      const generalApplication = new GeneralApplication(new ApplicationType(ApplicationTypeOption.STAY_THE_CLAIM));
      getDraftClaimFromStoreMock.mockResolvedValueOnce({
        case_data: {
          claimantResponse: new ClaimantResponse(),
          generalApplication,
        },
      });
      const claim = {
        isClaimantIntentionPending: jest.fn().mockReturnValue(false),
        id: '1645882162449409',
      } as unknown as Claim;
      jest
        .spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails')
        .mockResolvedValueOnce(claim);

      const result = await refreshDraftStoreClaimFrom(req);

      expect(result.generalApplication).toBe(generalApplication);
      expect(result.claimantResponse).toBeInstanceOf(ClaimantResponse);
    });

    it('removes a database claimant response from the journey cache when refreshing', async () => {
      req.params = {id: '1645882162449409'};
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      const durableResponse = new ClaimantResponse();
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue({
        fromRedis: false,
        rawResponse: {payload: {claimantResponse: durableResponse}},
      });
      const claim = {
        isClaimantIntentionPending: jest.fn().mockReturnValue(false),
        id: '1645882162449409',
      } as unknown as Claim;
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(claim);

      const result = await refreshDraftStoreClaimFrom(req);

      expect(result.claimantResponse).toBe(durableResponse);
      const savedClaim = (saveDraftClaim as jest.Mock).mock.calls.at(-1)[1] as Claim;
      expect(savedClaim.claimantResponse).toBeUndefined();
    });

    it('keeps an unmigrated redis claimant response when refreshing the journey cache', async () => {
      req.params = {id: '1645882162449409'};
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      const redisResponse = new ClaimantResponse();
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue({
        fromRedis: true,
        rawResponse: {payload: {claimantResponse: redisResponse}},
      });
      const claim = {
        isClaimantIntentionPending: jest.fn().mockReturnValue(false),
        id: '1645882162449409',
      } as unknown as Claim;
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(claim);

      const result = await refreshDraftStoreClaimFrom(req);

      expect(result.claimantResponse).toBe(redisResponse);
      const savedClaim = (saveDraftClaim as jest.Mock).mock.calls.at(-1)[1] as Claim;
      expect(savedClaim.claimantResponse).toBe(redisResponse);
    });

    it('does not copy a redis claimant response when the durable draft is missing', async () => {
      req.params = {id: '1645882162449409'};
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getClaimantResponseDraft as jest.Mock).mockResolvedValue(null);
      getDraftClaimFromStoreMock.mockResolvedValueOnce({
        case_data: {
          claimantResponse: new ClaimantResponse(),
        },
      });
      const claim = {
        isClaimantIntentionPending: jest.fn().mockReturnValue(false),
        id: '1645882162449409',
      } as unknown as Claim;
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(claim);

      const result = await refreshDraftStoreClaimFrom(req);

      expect(result.claimantResponse).toBeUndefined();
    });

    it('should throw an error if the claim does not exist', async () => {
      jest
        .spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails')
        .mockResolvedValueOnce(null);
      try {
        await refreshDraftStoreClaimFrom( req);
      } catch (err) {
        expect(err.message).toBe('Case not found...');
      }

      expect(req.session.caseReference).toBeUndefined();
    });
  });
});
