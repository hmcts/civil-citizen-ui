import {RequestHandler, Response} from 'express';
import claimCheckAnswersController from '../../../../../main/routes/features/claim/checkAnswersController';
import {CLAIM_CONFIRMATION_URL, CLAIM_INCOMPLETE_SUBMISSION_URL} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {YesNo} from 'form/models/yesNo';
import {Claim} from 'models/claim';
import {ClaimDetails} from 'form/models/claim/details/claimDetails';
import {HelpWithFees} from 'form/models/claim/details/helpWithFees';
import {Party} from 'models/party';
import {Email} from 'models/Email';
import {PartyPhone} from 'models/PartyPhone';
import {GenericForm} from 'form/models/genericForm';
import {StatementOfTruthFormClaimIssue} from 'form/models/statementOfTruth/statementOfTruthFormClaimIssue';
import {getStashedClaimOrFromStore} from 'common/utils/claimRequestLocals';
import {getDraftClaim, updateDraftClaim, deleteDraftClaim} from 'modules/draft-store/draftStoreManagerService';
import {getStatementOfTruth, getSummarySections, saveStatementOfTruth} from 'services/features/claim/checkAnswers/checkAnswersService';
import {submitClaim} from 'services/features/claim/submission/submitClaim';
import {saveClaimFee} from 'services/features/claim/amount/claimFeesService';
import {calculateInterestToDate} from 'common/utils/interestUtils';
import {isCarmEnabledForCase, isDraftClaimDatabaseEnabled} from '../../../../../main/app/auth/launchdarkly/launchDarklyClient';
import {CivilServiceClient} from 'client/civilServiceClient';
import {CallbackError} from 'client/common/error/callbackError';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../utils/getRouteHandler';
import {failSessionSave, succeedSessionSave, trackSessionSave} from '../../../../utils/sessionSave';
import * as ccdTranslationService from 'services/translation/claim/ccdTranslation';
import {app} from '../../../../../main/app-instance';
import {checkYourAnswersClaimGuard} from 'routes/guards/checkYourAnswersGuard';
import {
  deleteDraftClaimFromStore,
  getDraftClaimFromStore,
  saveDraftClaim,
} from 'modules/draft-store/draftStoreService';

jest.mock('common/utils/claimRequestLocals', () => ({
  getStashedClaimOrFromStore: jest.fn(),
  stashClaimOnRequest: jest.fn(),
}));
jest.mock('modules/draft-store/draftStoreManagerService');
jest.mock('modules/draft-store/draftStoreService', () => ({
  ...jest.requireActual('modules/draft-store/draftStoreService'),
  getDraftClaimFromStore: jest.fn(),
  saveDraftClaim: jest.fn(),
  deleteDraftClaimFromStore: jest.fn(),
}));
jest.mock('services/features/claim/checkAnswers/checkAnswersService', () => ({
  getSummarySections: jest.fn(),
  getStatementOfTruth: jest.fn(),
  saveStatementOfTruth: jest.fn(),
}));
jest.mock('services/features/claim/submission/submitClaim', () => ({
  submitClaim: jest.fn(),
}));
jest.mock('services/features/claim/amount/claimFeesService', () => ({
  saveClaimFee: jest.fn(),
}));
jest.mock('common/utils/interestUtils', () => ({
  calculateInterestToDate: jest.fn(),
}));
jest.mock('../../../../../main/app/auth/launchdarkly/launchDarklyClient');
jest.mock('i18next', () => ({
  t: (i: string) => i,
  use: jest.fn(),
}));

describe('Claim - Check answers', () => {
  const getHandler = getRouteHandler(claimCheckAnswersController, 'get');
  const postHandler = getRouteHandler(claimCheckAnswersController, 'post');
  const viewPath = 'features/claim/check-answers';
  const pageTitle = 'PAGES.CHECK_YOUR_ANSWER.TITLE';
  let req: Partial<AppRequest>;
  let res: ReturnType<typeof createMockResponse>;
  let next: jest.Mock;
  const mockGetStashedClaim = getStashedClaimOrFromStore as jest.Mock;
  const mockGetDraftClaim = getDraftClaim as jest.Mock;
  const mockGetSummarySections = getSummarySections as jest.Mock;
  const mockGetStatementOfTruth = getStatementOfTruth as jest.Mock;
  const mockSaveStatementOfTruth = saveStatementOfTruth as jest.Mock;
  const mockSubmitClaim = submitClaim as jest.Mock;
  const mockSaveClaimFee = saveClaimFee as jest.Mock;
  const mockCalculateInterestToDate = calculateInterestToDate as jest.Mock;
  const mockIsCarmEnabledForCase = isCarmEnabledForCase as jest.Mock;
  const mockIsDraftClaimDatabaseEnabled = isDraftClaimDatabaseEnabled as jest.Mock;
  const mockUpdateDraftClaim = updateDraftClaim as jest.Mock;
  const mockDeleteDraftClaim = deleteDraftClaim as jest.Mock;
  const mockGetDraftClaimFromStore = getDraftClaimFromStore as jest.Mock;
  const mockSaveDraftClaim = saveDraftClaim as jest.Mock;
  const mockDeleteDraftClaimFromStore = deleteDraftClaimFromStore as jest.Mock;

  const signedBody = {
    signed: 'Test',
    type: 'qualified',
    isFullAmountRejected: 'true',
    directionsQuestionnaireSigned: 'Test',
    signerRole: 'Test',
    signerName: 'Test',
    acceptNoChangesAllowed: 'true',
  };

  const buildClaim = (helpWithFees: YesNo, withClaimantPhone = true): Claim => {
    const claim = new Claim();
    claim.applicant1 = new Party();
    claim.applicant1.emailAddress = new Email('aaaa@gmail.com');
    if (withClaimantPhone) {
      claim.applicant1.partyPhone = new PartyPhone('07557350546');
    }
    claim.respondent1 = new Party();
    claim.respondent1.emailAddress = new Email('aaaa@gmail.com');
    claim.respondent1.partyPhone = new PartyPhone('07557350546');
    claim.claimDetails = new ClaimDetails();
    claim.claimDetails.helpWithFees = new HelpWithFees(helpWithFees);
    claim.totalClaimAmount = 1000;
    return claim;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    req = {
      session: createMockSession({user: {id: 'user-id'}, draftId: 'draft-123', save: succeedSessionSave()}),
      body: {},
      query: {},
      cookies: {},
    };
    res = createMockResponse();
    next = jest.fn();
    mockGetStashedClaim.mockResolvedValue(buildClaim(YesNo.NO));
    mockGetDraftClaim.mockResolvedValue({
      claimResponse: {case_data: buildClaim(YesNo.NO)},
      rawResponse: {draftId: 'draft-123'},
      createdAt: '2026-08-01T10:00:00.000Z',
    });
    mockGetSummarySections.mockReturnValue({sections: []});
    mockGetStatementOfTruth.mockReturnValue(new StatementOfTruthFormClaimIssue(false));
    mockSaveStatementOfTruth.mockResolvedValue(undefined);
    mockSaveClaimFee.mockResolvedValue(undefined);
    mockCalculateInterestToDate.mockResolvedValue(0);
    mockIsCarmEnabledForCase.mockResolvedValue(true);
    mockIsDraftClaimDatabaseEnabled.mockResolvedValue(true);
    mockUpdateDraftClaim.mockResolvedValue(undefined);
    mockDeleteDraftClaim.mockResolvedValue(undefined);
    mockGetDraftClaimFromStore.mockResolvedValue({});
    mockSaveDraftClaim.mockResolvedValue(undefined);
    mockDeleteDraftClaimFromStore.mockResolvedValue(undefined);
    jest.spyOn(CivilServiceClient.prototype, 'getClaimFeeData').mockResolvedValue({
      calculatedAmountInPence: '50',
    } as never);
  });

  describe('on GET', () => {
    it('should render check answers', async () => {
      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle,
        form: expect.any(GenericForm),
        summarySections: {sections: []},
      }));
    });

    it('should call next when loading the claim fails', async () => {
      const error = new Error('error');
      mockGetStashedClaim.mockRejectedValue(error);

      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.render).not.toHaveBeenCalled();
    });
  });

  describe('on POST', () => {
    it('should re-render when the statement of truth is unsigned', async () => {
      req.body = {
        type: 'qualified',
        isFullAmountRejected: 'true',
        directionsQuestionnaireSigned: 'Test',
        signerRole: 'Test',
        signerName: 'Test',
      };

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle,
        form: expect.any(GenericForm),
      }));
      const form = (res.render as jest.Mock).mock.calls[0][1].form as GenericForm<unknown>;
      expect(form.hasErrors()).toBe(true);
      expect(form.errorFor('signed')).toBe('ERRORS.STATEMENT_OF_TRUTH_REQUIRED_MESSAGE');
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('should re-render when claimant phone number is missing', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.NO, false)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({form: expect.any(GenericForm)}));
      const form = (res.render as jest.Mock).mock.calls[0][1].form as GenericForm<unknown>;
      expect(form.hasErrors()).toBe(true);
      expect(form.errorFor('alternativeTelephone')).toBe('ERRORS.ENTER_VALID_PHONE_CLAIMANT');
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('should redirect to confirmation and delete the draft when help with fees is yes', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.YES)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const submittedClaim = new Claim();
      submittedClaim.id = 'claim-id';
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockDeleteDraftClaim).toHaveBeenCalledWith(req, 'draft-123');
      expect(mockUpdateDraftClaim).not.toHaveBeenCalled();
      expect(req.session.draftId).toBeUndefined();
      expect(res.clearCookie).toHaveBeenCalledWith('eligibilityCompleted');
      expect(res.clearCookie).toHaveBeenCalledWith('eligibility');
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL));
    });

    it('should delete the redis draft when the database flag is off and help with fees is no', async () => {
      mockIsDraftClaimDatabaseEnabled.mockResolvedValue(false);
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.NO)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockDeleteDraftClaim).toHaveBeenCalledWith(req, 'draft-123');
      expect(mockUpdateDraftClaim).not.toHaveBeenCalled();
      expect(req.session.draftId).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL));
    });

    it('should redirect to confirmation and keep the db draft when help with fees is no', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.NO)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';
      submittedClaim.legacyCaseReference = '000JE005';
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockUpdateDraftClaim).toHaveBeenCalledWith(
        req,
        expect.objectContaining({
          id: submittedClaim.id,
          legacyCaseReference: '000JE005',
        }),
        'draft-123',
      );
      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
      expect(mockDeleteDraftClaimFromStore).not.toHaveBeenCalled();
      expect(req.session.draftId).toBeUndefined();
      expect(res.clearCookie).toHaveBeenCalledWith('eligibilityCompleted');
      expect(res.clearCookie).toHaveBeenCalledWith('eligibility');
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL));
    });

    it('regression: fee-paying redis draft moves to payment key and clears working draft', async () => {
      mockGetDraftClaimFromStore.mockResolvedValue({case_data: buildClaim(YesNo.NO)});
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.NO)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';
      submittedClaim.legacyCaseReference = '000JE005';
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockSaveDraftClaim).toHaveBeenCalledWith(
        `${submittedClaim.id}user-id`,
        expect.objectContaining({
          id: submittedClaim.id,
          legacyCaseReference: '000JE005',
        }),
        true,
        'user-id',
      );
      expect(mockDeleteDraftClaimFromStore).toHaveBeenCalledWith('user-id');
      expect(mockUpdateDraftClaim).not.toHaveBeenCalled();
      expect(mockDeleteDraftClaim).not.toHaveBeenCalled();
      expect(req.session.draftId).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL));
    });

    it('should redirect to incomplete submission without submitting when the draft has no claim details', async () => {
      const draftWithoutClaimDetails = buildClaim(YesNo.NO);
      draftWithoutClaimDetails.claimDetails = undefined;
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: draftWithoutClaimDetails},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      req.body = signedBody;
      const postRoute = (claimCheckAnswersController as unknown as {
        stack: Array<{route?: {methods: Record<string, boolean>; stack: Array<{handle: RequestHandler}>}}>;
      }).stack.find((layer) => layer.route?.methods.post).route;
      const [postGuard] = postRoute.stack.map((layer) => layer.handle);

      await postGuard(req as AppRequest, res as unknown as Response, next);

      expect(postGuard).toBe(checkYourAnswersClaimGuard);
      expect(res.redirect).toHaveBeenCalledWith(CLAIM_INCOMPLETE_SUBMISSION_URL);
      expect(next).not.toHaveBeenCalled();
      expect(mockSubmitClaim).not.toHaveBeenCalled();
    });

    it('should call next when submitting the claim fails', async () => {
      const error = new Error('error');
      mockGetDraftClaim.mockRejectedValue(error);

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });

    it('should still redirect to confirmation when payment draft linking fails after CCD accept', async () => {
      const draftClaim = buildClaim(YesNo.NO);
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';
      submittedClaim.legacyCaseReference = '000JE005';

      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: draftClaim},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      mockUpdateDraftClaim.mockRejectedValueOnce(new Error('link draft to case failed'));
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockSubmitClaim).toHaveBeenCalledTimes(1);
      expect(next).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL),
      );
    });

    it('should still redirect to confirmation when help-with-fees draft deletion fails after CCD accept', async () => {
      const draftClaim = buildClaim(YesNo.YES);
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';

      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: draftClaim},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      mockSubmitClaim.mockResolvedValue(submittedClaim);
      mockDeleteDraftClaim.mockRejectedValueOnce(new Error('delete draft failed'));
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockSubmitClaim).toHaveBeenCalledTimes(1);
      expect(mockDeleteDraftClaim).toHaveBeenCalledTimes(1);
      expect(next).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL),
      );
    });

    describe('session save after the claim is submitted', () => {
      const submittedClaim = new Claim();
      submittedClaim.id = '1790322528949860';
      const confirmationUrl = constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL);

      beforeEach(() => {
        mockSubmitClaim.mockResolvedValue(submittedClaim);
        req.body = signedBody;
      });

      it('should redirect to confirmation only after the session without the draft id is saved', async () => {
        const {save, events} = trackSessionSave(res);
        let draftIdWhenSaved: string | undefined = 'not saved';
        req.session.save = jest.fn((callback) => {
          draftIdWhenSaved = req.session.draftId;
          return save(callback);
        }) as never;

        await postHandler(req as AppRequest, res as unknown as Response, next);

        expect(events).toEqual(['saved', 'redirected']);
        expect(draftIdWhenSaved).toBeUndefined();
        expect(res.redirect).toHaveBeenCalledWith(confirmationUrl);
      });

      it('should still redirect to confirmation when the session save fails', async () => {
        req.session.save = failSessionSave() as never;

        await postHandler(req as AppRequest, res as unknown as Response, next);

        expect(req.session.save).toHaveBeenCalledTimes(1);
        expect(mockSubmitClaim).toHaveBeenCalledTimes(1);
        expect(next).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledTimes(1);
        expect(res.redirect).toHaveBeenCalledWith(confirmationUrl);
      });

      it('should not save the session when the claim submission fails', async () => {
        const error = new Error('unexpected submit failure');
        mockSubmitClaim.mockRejectedValue(error);
        req.session.save = jest.fn() as never;

        await postHandler(req as AppRequest, res as unknown as Response, next);

        expect(req.session.save).not.toHaveBeenCalled();
        expect(next).toHaveBeenCalledWith(error);
        expect(res.redirect).not.toHaveBeenCalled();
      });
    });

    describe('retry after the draft could not be linked to the CCD case', () => {
      const redisStore = new Map<string, string>();

      beforeEach(() => {
        redisStore.clear();
        app.locals.draftStoreClient = {
          get: jest.fn((key: string) => Promise.resolve(redisStore.get(key) ?? null)),
          set: jest.fn((key: string, value: string, ...options: unknown[]) => {
            if (options.includes('NX') && redisStore.has(key)) {
              return Promise.resolve(null);
            }
            redisStore.set(key, value);
            return Promise.resolve('OK');
          }),
          del: jest.fn((key: string) => Promise.resolve(Number(redisStore.delete(key)))),
        };
        mockSubmitClaim.mockImplementation(
          jest.requireActual('services/features/claim/submission/submitClaim').submitClaim,
        );
        jest.spyOn(ccdTranslationService, 'translateDraftClaimToCCDR2').mockReturnValue({} as never);
        mockUpdateDraftClaim.mockImplementation((_req: AppRequest, claim: Claim) =>
          claim.id ? Promise.reject(new Error('link draft to case failed')) : Promise.resolve(undefined));
        mockDeleteDraftClaim.mockRejectedValue(new Error('delete draft failed'));
      });

      it.each([
        ['without help with fees', YesNo.NO],
        ['with help with fees', YesNo.YES],
      ])('should not create a second CCD case when the blank draft is resubmitted %s', async (_label, helpWithFees) => {
        mockGetDraftClaim.mockImplementation(() => Promise.resolve({
          claimResponse: {case_data: buildClaim(helpWithFees)},
          rawResponse: {draftId: 'draft-123'},
          createdAt: '2026-08-01T10:00:00.000Z',
        }));
        const submittedClaim = new Claim();
        submittedClaim.id = '1790322528949860';
        submittedClaim.legacyCaseReference = '000JE005';
        const submitDraftClaimSpy = jest
          .spyOn(CivilServiceClient.prototype, 'submitDraftClaim')
          .mockResolvedValue(submittedClaim);
        req.body = signedBody;

        await postHandler(req as AppRequest, res as unknown as Response, next);

        const retryReq = {
          session: createMockSession({user: {id: 'user-id'}, save: succeedSessionSave()}),
          body: signedBody,
          query: {},
          cookies: {},
        } as unknown as AppRequest;
        const retryRes = createMockResponse();
        const retryNext = jest.fn();
        await postHandler(retryReq, retryRes as unknown as Response, retryNext);

        const confirmationUrl = constructResponseUrlWithIdParams(submittedClaim.id, CLAIM_CONFIRMATION_URL);
        expect(submitDraftClaimSpy).toHaveBeenCalledTimes(1);
        expect(next).not.toHaveBeenCalled();
        expect(retryNext).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledWith(confirmationUrl);
        expect(retryRes.redirect).toHaveBeenCalledWith(confirmationUrl);
      });
    });

    it('should re-render check answers with GDS errors when submitClaim throws CallbackError with field errors', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.YES)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      mockGetSummarySections.mockReturnValue({
        sections: [{
          title: 'Their details',
          summaryList: {
            rows: [{
              key: {text: 'Email'},
              value: {html: 'notanemail'},
              ccdFieldId: 'respondent1.partyEmail',
            }],
          },
        }],
      });
      mockSubmitClaim.mockRejectedValue(new CallbackError(
        [],
        [
          {id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'},
          {id: 'unknown.field', message: 'Something else'},
        ],
      ));
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        form: expect.any(GenericForm),
        unmappedCcdFieldErrors: [{
          id: 'unknown.field',
          message: 'Something else',
          anchorId: 'ccd-field-unknown-field',
        }],
      }));
      const form = (res.render as jest.Mock).mock.calls[0][1].form as GenericForm<unknown>;
      expect(form.hasErrors()).toBe(true);
      expect(form.errorFor('ccd-field-respondent1-partyEmail'))
        .toBe('ERRORS.ENTER_VALID_ANSWER_BEFORE_SUBMITTING');
      expect(form.getErrors().some(error => error.href === '#ccd-field-unknown-field')).toBe(true);
      const summarySections = (res.render as jest.Mock).mock.calls[0][1].summarySections;
      expect(summarySections.sections[0].summaryList.rows[0].value.html)
        .toContain('id="ccd-field-respondent1-partyEmail"');
      expect(summarySections.sections[0].summaryList.rows[0].value.html)
        .toContain('govuk-error-message');
      expect(summarySections.sections[0].summaryList.rows[0].value.html)
        .toContain('ERRORS.ENTER_VALID_ANSWER_BEFORE_SUBMITTING');
      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('should call next when submitClaim throws CallbackError with only callbackErrors so the error page is used', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.YES)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const callbackError = new CallbackError([
        'There is a technical issue causing a delay. You do not need to do anything. Please come back later.',
      ]);
      mockSubmitClaim.mockRejectedValue(callbackError);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(callbackError);
      expect(res.render).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('should call next when submitClaim throws mixed callbackErrors and field_errors so both show on the error page', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.YES)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const mixedError = new CallbackError(
        ['Business process must be finished before you can submit'],
        [{id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'}],
      );
      mockSubmitClaim.mockRejectedValue(mixedError);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(mixedError);
      expect(res.render).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('should call next when submitClaim throws a non-CallbackError', async () => {
      mockGetDraftClaim.mockResolvedValue({
        claimResponse: {case_data: buildClaim(YesNo.YES)},
        rawResponse: {draftId: 'draft-123'},
        createdAt: '2026-08-01T10:00:00.000Z',
      });
      const error = new Error('unexpected submit failure');
      mockSubmitClaim.mockRejectedValue(error);
      req.body = signedBody;

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });
});
