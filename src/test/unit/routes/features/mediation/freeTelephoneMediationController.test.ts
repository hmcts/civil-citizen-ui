import {NextFunction, Response} from 'express';
import {generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {Party} from 'models/party';
import {PartyType} from 'models/partyType';
import {CaseState} from 'form/models/claimDetails';
import freeTelephoneMediationController from 'routes/features/mediation/freeTelephoneMediationController';
import {CITIZEN_FREE_TELEPHONE_MEDIATION_URL} from 'routes/urls';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';

jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(),
  getCaseDataFromStore: jest.fn(),
}));

jest.mock('modules/draft-store/response/responseDraftStoreService', () => ({
  getResponseClaimById: jest.fn(),
}));

const mockGenerateRedisKey = generateRedisKey as jest.Mock;
const mockGetCaseData = getCaseDataFromStore as jest.Mock;
const mockGetResponseClaimById = getResponseClaimById as jest.Mock;

const claimId = '1111';
const viewPath = 'features/mediation/free-telephone-mediation';

const claimFor = (type: PartyType): Claim => {
  const claim = new Claim();
  claim.respondent1 = new Party();
  claim.respondent1.type = type;
  return claim;
};

const invoke = async (overrides: Partial<AppRequest> = {}) => {
  const res = createMockResponse();
  const next = jest.fn() as NextFunction;
  const req = {
    params: {id: claimId},
    body: {},
    query: {},
    cookies: {},
    session: createMockSession({user: {id: 'user-1'}}),
    ...overrides,
  };
  await getRouteHandler(freeTelephoneMediationController, 'get', CITIZEN_FREE_TELEPHONE_MEDIATION_URL)(
    req as AppRequest,
    res as unknown as Response,
    next,
  );
  return {res, next};
};

describe('Free Telephone Mediation Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerateRedisKey.mockReturnValue('12345');
  });

  it('should fall back to response draft when legacy Redis key is missing', async () => {
    mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
      if (!doNotThrowError) {
        throw new Error('Case not found...');
      }
      return new Claim();
    });
    mockGetResponseClaimById.mockResolvedValue(claimFor(PartyType.ORGANISATION));

    const {res, next} = await invoke();

    expect(mockGetCaseData).toHaveBeenCalledWith('12345', true);
    expect(mockGetResponseClaimById).toHaveBeenCalled();
    expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({isBusiness: true}));
    expect(next).not.toHaveBeenCalled();
  });

  describe('on GET', () => {
    it('should return free telephone mediation page successfully when defendant is business', async () => {
      const claim = claimFor(PartyType.ORGANISATION);
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(claim);

      const {res} = await invoke();

      expect(mockGetResponseClaimById).toHaveBeenCalledWith(
        expect.objectContaining({params: {id: claimId}}),
        claimId,
      );
      expect(res.render).toHaveBeenCalledWith(viewPath, {
        isBusiness: true,
        pageTitle: 'PAGES.FREE_TELEPHONE_MEDIATION.PAGE_TITLE',
      });
    });

    it('should return free telephone mediation page successfully when defendant is individual', async () => {
      const claim = claimFor(PartyType.INDIVIDUAL);
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(claim);

      const {res} = await invoke();

      expect(res.render).toHaveBeenCalledWith(viewPath, {
        isBusiness: false,
        pageTitle: 'PAGES.FREE_TELEPHONE_MEDIATION.PAGE_TITLE',
      });
    });

    it('should use redis claim when claimant intention is pending', async () => {
      const claim = claimFor(PartyType.ORGANISATION);
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);

      const {res} = await invoke();

      expect(mockGetResponseClaimById).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(viewPath, {
        isBusiness: true,
        pageTitle: 'PAGES.FREE_TELEPHONE_MEDIATION.PAGE_TITLE',
      });
    });

    it('should call next when there is a Redis error', async () => {
      const error = new Error('redis failure');
      mockGetCaseData.mockRejectedValue(error);

      const {next} = await invoke();

      expect(next).toHaveBeenCalledWith(error);
    });
  });
});
