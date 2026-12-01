import {getClaimBusinessProcess, getClaimById, getDashboardClaimById, refreshDraftStoreClaimFrom} from 'modules/utilityService';
import {CivilServiceClient} from 'client/civilServiceClient';
import {Claim} from 'models/claim';
import {BusinessProcess} from 'models/businessProcess';
import {AppRequest, AppSession} from 'models/AppRequest';
import {Party} from 'models/party';
import {getCaseDataFromStore, getDraftClaimFromStore, saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {loadDurableGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftSync';
import {syncCaseReferenceCookie} from 'modules/cookie/caseReferenceCookie';
import {ClaimantResponse} from 'models/claimantResponse';
import {GeneralApplication} from 'models/generalApplication/GeneralApplication';
import {ApplicationType, ApplicationTypeOption} from 'models/generalApplication/applicationType';

jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(),
  getCaseDataFromStore: jest.fn(),
  saveDraftClaim: jest.fn(),
  deleteDraftClaimFromStore: jest.fn(),
  getClaimById: jest.fn(),
  getDraftClaimFromStore: jest.fn(),
}));

jest.mock('modules/cookie/caseReferenceCookie', () => ({
  syncCaseReferenceCookie: jest.fn(),
}));

jest.mock('modules/draft-store/generalApplication/generalApplicationDraftSync', () => ({
  loadDurableGeneralApplication: jest.fn(),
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
      (loadDurableGeneralApplication as jest.Mock).mockResolvedValue(null);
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

    it('loads a database general application when Redis only has an empty one', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.id = '1645882162449409';
      claim.generalApplication = new GeneralApplication();
      const application = new GeneralApplication(new ApplicationType(ApplicationTypeOption.STAY_THE_CLAIM));
      getCaseDataFromStoreMock.mockResolvedValueOnce(claim);
      (loadDurableGeneralApplication as jest.Mock).mockResolvedValueOnce(application);

      const result = await getClaimById('1645882162449409', createRequest());

      expect(result.generalApplication).toBe(application);
      expect(loadDurableGeneralApplication).toHaveBeenCalledWith(expect.anything(), '1645882162449409');
    });

    it('loads a database general application when Redis does not have one', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.id = '1645882162449409';
      const application = new GeneralApplication(new ApplicationType(ApplicationTypeOption.STAY_THE_CLAIM));
      getCaseDataFromStoreMock.mockResolvedValueOnce(claim);
      (loadDurableGeneralApplication as jest.Mock).mockResolvedValueOnce(application);
      const request = createRequest();

      const result = await getClaimById('1645882162449409', request);

      expect(result.generalApplication).toBe(application);
      expect(loadDurableGeneralApplication).toHaveBeenCalledWith(request, '1645882162449409');
    });
  });

  describe('getDashboardClaimById', () => {
    const request = {
      params: { id: '1645882162449409' },
      session: { user: { id: 'user-123' } },
    } as unknown as AppRequest;

    beforeEach(() => {
      jest.clearAllMocks();
      (getCaseDataFromStore as jest.Mock).mockResolvedValue(new Claim());
    });

    it('should sync latest claim from civil service and preserve claimant response from cache', async () => {
      const cachedClaim = new Claim();
      cachedClaim.applicant1 = {} as Claim['applicant1'];
      cachedClaim.claimantResponse = new ClaimantResponse();
      const latestClaim = { id: '1645882162449409' } as Claim;

      (getCaseDataFromStore as jest.Mock).mockResolvedValueOnce(cachedClaim);
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(latestClaim);

      const result = await getDashboardClaimById(request.params.id, request, true);

      expect(result).toBe(latestClaim);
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
