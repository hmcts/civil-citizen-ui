import {NextFunction, Response} from 'express';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {CaseState} from 'form/models/claimDetails';
import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo} from 'form/models/yesNo';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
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
}));

jest.mock('modules/draft-store/claimantResponse/claimantResponseDraftStoreService', () => ({
  readClaimantResponseClaim: jest.fn(),
}));

const mockGetMediationCarm = getMediationCarm as jest.Mock;
const mockSaveMediationCarm = saveMediationCarm as jest.Mock;
const mockGenerateRedisKey = generateRedisKey as jest.Mock;
const mockReadClaim = readClaimantResponseClaim as jest.Mock;

const claimId = '1111';
const redisKey = '12345';
const viewPath = 'features/common/yes-no-common-page';

const defendantClaim = (): Claim => {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
  claim.respondent1 = {partyPhone: {phone: '111111'}} as Claim['respondent1'];
  return claim;
};

const claimantClaim = (): Claim => {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
  claim.applicant1 = {partyPhone: {phone: '444444'}} as Claim['applicant1'];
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
    mockReadClaim.mockResolvedValue(defendantClaim());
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
      mockReadClaim.mockResolvedValue(claimantClaim());

      const {res} = await invoke('get');

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageText: expect.stringContaining('444444'),
      }));
    });

    it('should preselect option when mediation phone answer already exists', async () => {
      mockGetMediationCarm.mockResolvedValue(
        new MediationCarm(undefined, undefined, undefined, undefined, new GenericYesNo(YesNo.YES)),
      );

      const {res} = await invoke('get');

      expect(rendered(res).form.model.option).toBe(YesNo.YES);
    });

    it('should use string partyPhone when returned as a string value', async () => {
      const claim = defendantClaim();
      claim.respondent1 = {partyPhone: '222222'} as Claim['respondent1'];
      mockReadClaim.mockResolvedValue(claim);

      const {res} = await invoke('get');

      expect(rendered(res).pageText).toEqual(expect.stringContaining('222222'));
    });

    it('should call next when loading the phone confirmation fails', async () => {
      const error = new Error('redis failure');
      mockReadClaim.mockRejectedValue(error);

      const {next} = await invoke('get');

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('on POST', () => {
    it('should redirect page when NO', async () => {
      const {res} = await invoke('post', {body: {option: 'no'}});

      expect(mockSaveMediationCarm).toHaveBeenCalledWith(redisKey, expect.anything(), 'isMediationPhoneCorrect', expect.anything());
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
      const claim = claimantClaim();
      claim.applicant1 = {} as Claim['applicant1'];
      claim.claimantResponse = {
        mediation: {canWeUse: {mediationPhoneNumber: '333333'}},
      } as Claim['claimantResponse'];
      mockReadClaim.mockResolvedValue(claim);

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
      const claim = claimantClaim();
      claim.applicant1 = {} as Claim['applicant1'];
      claim.claimantResponse = {
        mediation: {
          companyTelephoneNumber: {
            option,
            mediationPhoneNumberConfirmation: '555111',
            mediationPhoneNumber: '555222',
          },
          canWeUse: {mediationPhoneNumber: '333333'},
        },
      } as Claim['claimantResponse'];
      mockReadClaim.mockResolvedValue(claim);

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
      const claim = claimantClaim();
      claim.applicant1 = undefined;
      mockReadClaim.mockResolvedValue(claim);

      const {res} = await invoke('post');

      expect(rendered(res).form.hasErrors()).toBe(true);
      expect(rendered(res).formatValues).toEqual([{
        keyError: 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_CLAIMANT',
        keyToReplace: '[number]',
        valueToReplace: '',
      }]);
    });

    it('should return defendant validation error without a phone when defendant party phone is missing', async () => {
      const claim = defendantClaim();
      claim.respondent1 = {} as Claim['respondent1'];
      mockReadClaim.mockResolvedValue(claim);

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
