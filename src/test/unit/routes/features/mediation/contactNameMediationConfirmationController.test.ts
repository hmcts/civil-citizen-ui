import {NextFunction, Response} from 'express';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {CaseState} from 'form/models/claimDetails';
import {generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {MediationCarm} from 'models/mediation/mediationCarm';
import {Party} from 'models/party';
import contactNameMediationConfirmationController from 'routes/features/mediation/contactNameMediationConfirmationController';
import {
  MEDIATION_ALTERNATIVE_CONTACT_PERSON_URL,
  MEDIATION_CONTACT_PERSON_CONFIRMATION_URL,
  MEDIATION_PHONE_CONFIRMATION_URL,
} from 'routes/urls';
import {getMediationCarm, saveMediationCarm} from 'services/features/response/mediation/mediationService';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';

jest.mock('i18next', () => ({
  t: (key: string, options?: Record<string, unknown>) => {
    const extras = Object.entries(options ?? {})
      .filter(([name, value]) => name !== 'lng' && typeof value === 'string' && value.length > 0)
      .map(([, value]) => value);
    return [key, ...extras].join(' ');
  },
}));

jest.mock('services/features/response/mediation/mediationService', () => ({
  getMediationCarm: jest.fn(),
  saveMediationCarm: jest.fn(),
}));

jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(),
  getCaseDataFromStore: jest.fn(),
}));

jest.mock('modules/draft-store/response/responseDraftStoreService', () => ({
  getResponseClaimById: jest.fn(),
}));

const mockGetMediationCarm = getMediationCarm as jest.Mock;
const mockSaveMediationCarm = saveMediationCarm as jest.Mock;
const mockGenerateRedisKey = generateRedisKey as jest.Mock;
const mockGetCaseData = getCaseDataFromStore as jest.Mock;
const mockGetResponseClaimById = getResponseClaimById as jest.Mock;

const claimId = '1111';
const redisKey = '12345';
const viewPath = 'features/common/yes-no-common-page';

const defendantClaim = (): Claim => {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
  claim.respondent1 = new Party();
  claim.respondent1.partyDetails = {contactPerson: 'Jane Contact'};
  return claim;
};

const invoke = async (method: 'get' | 'post', overrides: Partial<AppRequest> = {}) => {
  const res = createMockResponse();
  const next = jest.fn() as NextFunction;
  const req = {
    params: {id: claimId},
    body: {},
    query: {},
    cookies: {lang: 'en'},
    session: createMockSession({user: {id: 'user-1'}}),
    ...overrides,
  };
  await getRouteHandler(contactNameMediationConfirmationController, method, MEDIATION_CONTACT_PERSON_CONFIRMATION_URL)(
    req as AppRequest,
    res as unknown as Response,
    next,
  );
  return {res, next};
};

const renderedForm = (res: ReturnType<typeof createMockResponse>) =>
  (res.render as jest.Mock).mock.calls[0][1].form;

describe('Mediation Contact Person Mediation Confirmation Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerateRedisKey.mockReturnValue(redisKey);
    mockGetCaseData.mockResolvedValue(new Claim());
    mockGetResponseClaimById.mockResolvedValue(defendantClaim());
    mockGetMediationCarm.mockResolvedValue(new MediationCarm());
    mockSaveMediationCarm.mockResolvedValue(undefined);
  });

  describe('on GET', () => {
    it('should return Contact Person Confirmation page', async () => {
      const {res} = await invoke('get');

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle: 'PAGES.MEDIATION_CONTACT_PERSON_CONFIRMATION.PAGE_TITLE',
        pageText: expect.stringContaining('Jane Contact'),
        isCarm: true,
      }));
    });

    it('should return contact person from response draft when legacy Redis key is missing or stale', async () => {
      const staleClaim = defendantClaim();
      staleClaim.respondent1.partyDetails = {contactPerson: 'Old Contact'};
      mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
        if (!doNotThrowError) {
          throw new Error('Case not found...');
        }
        return staleClaim;
      });
      const updatedClaim = defendantClaim();
      updatedClaim.respondent1.partyDetails = {contactPerson: 'Updated Contact'};
      mockGetResponseClaimById.mockResolvedValue(updatedClaim);

      const {res} = await invoke('get');

      expect(mockGetCaseData).toHaveBeenCalledWith(redisKey, true);
      expect(mockGetResponseClaimById).toHaveBeenCalledWith(expect.anything(), claimId);
      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageText: expect.stringContaining('Updated Contact'),
      }));
    });

    it('should call next when loading the contact person confirmation fails', async () => {
      const error = new Error('redis failure');
      mockGetCaseData.mockRejectedValue(error);

      const {next} = await invoke('get');

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('on POST', () => {
    it('should redirect page when NO', async () => {
      const {res} = await invoke('post', {body: {option: 'no'}});

      expect(mockSaveMediationCarm).toHaveBeenCalledWith(expect.objectContaining({params: {id: claimId}}), expect.anything(), 'isMediationContactNameCorrect');
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, MEDIATION_ALTERNATIVE_CONTACT_PERSON_URL));
    });

    it('should redirect page when Yes', async () => {
      const {res} = await invoke('post', {body: {option: 'yes'}});

      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, MEDIATION_PHONE_CONFIRMATION_URL));
    });

    it('should return error on incorrect input', async () => {
      const {res, next} = await invoke('post');

      const form = renderedForm(res);
      expect(form.hasErrors()).toBe(true);
      expect(form.errorFor('option')).toBe('ERRORS.VALID_YES_NO_OPTION_CARM_IE_NEU_NA');
      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('should call next when saving the contact person confirmation fails', async () => {
      const error = new Error('redis failure');
      mockSaveMediationCarm.mockRejectedValue(error);

      const {next} = await invoke('post', {body: {option: 'no'}});

      expect(next).toHaveBeenCalledWith(error);
    });
  });
});
