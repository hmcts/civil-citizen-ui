import {NextFunction, Response} from 'express';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {CaseState} from 'form/models/claimDetails';
import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo} from 'form/models/yesNo';
import {generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {MediationCarm} from 'models/mediation/mediationCarm';
import telephoneMediationConfirmationController from 'routes/features/mediation/telephoneMediationConfirmationController';
import {
  MEDIATION_ALTERNATIVE_PHONE_URL,
  MEDIATION_EMAIL_CONFIRMATION_URL,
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

const defendantClaim = (overrides: Record<string, unknown> = {respondent1: {partyPhone: {phone: '111111'}}}): Claim => {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
  return Object.assign(claim, overrides);
};

const claimantClaim = (overrides: Record<string, unknown> = {}): Claim => {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
  return Object.assign(claim, overrides);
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
  await getRouteHandler(telephoneMediationConfirmationController, method, MEDIATION_PHONE_CONFIRMATION_URL)(
    req as AppRequest,
    res as unknown as Response,
    next,
  );
  return {res, next};
};

const rendered = (res: ReturnType<typeof createMockResponse>) =>
  (res.render as jest.Mock).mock.calls[0][1];

describe('Mediation Email Mediation Confirmation Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerateRedisKey.mockReturnValue(redisKey);
    mockGetCaseData.mockResolvedValue(new Claim());
    mockGetResponseClaimById.mockResolvedValue(defendantClaim());
    mockGetMediationCarm.mockResolvedValue(new MediationCarm());
    mockSaveMediationCarm.mockResolvedValue(undefined);
  });

  describe('on GET', () => {
    it('should return Email Mediation Confirmation page', async () => {
      const {res} = await invoke('get');

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle: 'PAGES.MEDIATION_PHONE_CONFIRMATION.PAGE_TITLE',
        pageText: expect.stringContaining('111111'),
        isCarm: true,
      }));
    });

    it('should return claimant mediation phone confirmation page when claimant response is pending', async () => {
      mockGetCaseData.mockResolvedValue(claimantClaim({applicant1: {partyPhone: {phone: '444444'}}}));

      const {res} = await invoke('get');

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageText: expect.stringContaining('444444'),
      }));
    });

    it('should return phone from response draft when legacy Redis key is missing or stale', async () => {
      mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
        if (!doNotThrowError) {
          throw new Error('Case not found...');
        }
        return defendantClaim({respondent1: {partyPhone: {phone: '000000'}}});
      });
      mockGetResponseClaimById.mockResolvedValue(defendantClaim({respondent1: {partyPhone: {phone: '777777'}}}));

      const {res} = await invoke('get');

      expect(mockGetCaseData).toHaveBeenCalledWith(redisKey, true);
      expect(mockGetResponseClaimById).toHaveBeenCalledWith(expect.anything(), claimId);
      expect(rendered(res).pageText).toEqual(expect.stringContaining('777777'));
    });

    it('should preselect option when mediation phone answer already exists', async () => {
      mockGetMediationCarm.mockResolvedValue(
        new MediationCarm(undefined, undefined, undefined, undefined, new GenericYesNo(YesNo.YES)),
      );

      const {res} = await invoke('get');

      expect(rendered(res).form.model.option).toBe(YesNo.YES);
    });

    it('should use string partyPhone when returned as a string value', async () => {
      mockGetResponseClaimById.mockResolvedValue(defendantClaim({respondent1: {partyPhone: '222222'}}));

      const {res} = await invoke('get');

      expect(rendered(res).pageText).toEqual(expect.stringContaining('222222'));
    });

    it('should call next when loading the phone confirmation fails', async () => {
      const error = new Error('redis failure');
      mockGetCaseData.mockRejectedValue(error);

      const {next} = await invoke('get');

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('on POST', () => {
    it('should redirect page when NO', async () => {
      const {res} = await invoke('post', {body: {option: 'no'}});

      expect(mockSaveMediationCarm).toHaveBeenCalledWith(expect.objectContaining({params: {id: claimId}}), expect.anything(), 'isMediationPhoneCorrect');
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, MEDIATION_ALTERNATIVE_PHONE_URL));
    });

    it('should redirect page when Yes', async () => {
      const {res} = await invoke('post', {body: {option: 'yes'}});

      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, MEDIATION_EMAIL_CONFIRMATION_URL));
    });

    it('should return error on incorrect input', async () => {
      const {res, next} = await invoke('post');

      const view = rendered(res);
      expect(view.form.hasErrors()).toBe(true);
      expect(view.formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_RESPONDENT',
        keyToReplace: '[phone number]',
        valueToReplace: '111111',
      }]);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('should use claimant fallback phone number when claimant party phone is missing', async () => {
      mockGetCaseData.mockResolvedValue(claimantClaim({
        claimantResponse: {
          mediation: {canWeUse: {mediationPhoneNumber: '333333'}},
        },
      }));

      const {res} = await invoke('post');

      expect(rendered(res).form.hasErrors()).toBe(true);
      expect(rendered(res).formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_CLAIMANT',
        keyToReplace: '[number]',
        valueToReplace: '333333',
      }]);
    });

    it.each([
      {option: YesNo.YES, expectedPhone: '555111', otherPhone: '555222'},
      {option: YesNo.NO, expectedPhone: '555222', otherPhone: '555111'},
    ])('should redisplay the selected company phone for claimant option $option', async ({option, expectedPhone, otherPhone}) => {
      mockGetCaseData.mockResolvedValue(claimantClaim({
        respondent1: {partyPhone: {phone: '999999'}},
        claimantResponse: {
          mediation: {
            companyTelephoneNumber: {
              option,
              mediationPhoneNumberConfirmation: '555111',
              mediationPhoneNumber: '555222',
            },
            canWeUse: {mediationPhoneNumber: '333333'},
          },
        },
      }));

      const {res, next} = await invoke('post');

      const view = rendered(res);
      expect(view.form.hasErrors()).toBe(true);
      expect(view.pageText).toContain(expectedPhone);
      expect(view.pageText).not.toContain(otherPhone);
      expect(view.pageText).not.toContain('333333');
      expect(view.formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_CLAIMANT',
        keyToReplace: '[number]',
        valueToReplace: expectedPhone,
      }]);
      expect(res.render).toHaveBeenCalledTimes(1);
      expect(mockSaveMediationCarm).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('should return claimant validation error without a phone when no claimant phone source exists', async () => {
      mockGetCaseData.mockResolvedValue(claimantClaim());

      const {res} = await invoke('post');

      expect(rendered(res).form.hasErrors()).toBe(true);
      expect(rendered(res).formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_CLAIMANT',
        keyToReplace: '[number]',
        valueToReplace: '',
      }]);
    });

    it('should return defendant validation error without a phone when defendant party phone is missing', async () => {
      mockGetResponseClaimById.mockResolvedValue(defendantClaim({respondent1: {}}));

      const {res} = await invoke('post');

      expect(rendered(res).form.hasErrors()).toBe(true);
      expect(rendered(res).formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_RESPONDENT',
        keyToReplace: '[phone number]',
        valueToReplace: '',
      }]);
    });

    it('should call next when saving the phone confirmation fails', async () => {
      const error = new Error('redis failure');
      mockSaveMediationCarm.mockRejectedValue(error);

      const {next} = await invoke('post', {body: {option: 'no'}});

      expect(next).toHaveBeenCalledWith(error);
    });
  });
});
