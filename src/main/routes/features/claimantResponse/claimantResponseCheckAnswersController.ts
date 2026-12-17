import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {
  CLAIMANT_RESPONSE_CHECK_ANSWERS_URL,
  CLAIMANT_RESPONSE_CONFIRMATION_URL,
} from '../../urls';
import {
  getSummarySections,
  saveStatementOfTruth,
} from 'services/features/claimantResponse/checkAnswers/checkAnswersService';
import {GenericForm} from 'form/models/genericForm';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {StatementOfTruthForm} from 'form/models/statementOfTruth/statementOfTruthForm';
import {Claim} from 'models/claim';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {AppRequest} from 'models/AppRequest';
import {submitClaimantResponse} from 'services/features/claimantResponse/submitClaimantResponse';
import {YesNo} from 'common/form/models/yesNo';
import {claimantResponsecheckYourAnswersGuard } from 'routes/guards/claimantResponseCheckYourAnswersGuard';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {isMintiEnabledForCase, isCarmEnabledForCase} from '../../../app/auth/launchdarkly/launchDarklyClient';
import {getClaimantResponseClaimById} from 'modules/utilityService';
import {SpecificCourtLocation} from 'models/directionsQuestionnaire/hearing/specificCourtLocation';
import {ValidationError, Validator} from 'class-validator';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {validateOtherWitnesses} from 'services/features/directionsQuestionnaire/otherWitnessesService';
import {
  CcdFieldError,
  isCallbackFieldValidationError,
} from 'client/common/error/callbackError';
import {applyCcdFieldErrorsToCya} from 'common/utils/checkYourAnswer/ccdFieldErrorsOnCya';
import {t} from 'i18next';
import {getLng} from 'common/utils/languageToggleUtils';

const checkAnswersViewPath = 'features/claimantResponse/check-answers';
const validator = new Validator();
const claimantResponseCheckAnswersController = Router();

async function renderView(
  req: AppRequest,
  res: Response,
  form: GenericForm<StatementOfTruthForm>,
  claim: Claim,
  isCarmApplicable: boolean,
  isMintiApplicable: boolean,
  fieldErrors: CcdFieldError[] = [],
) {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const claimFee = convertToPoundsFilter(claim.claimFee?.calculatedAmountInPence);
  const summarySections = await getSummarySections(getRouteParam(req, 'id'), claim, lang, claimFee, isCarmApplicable, isMintiApplicable);
  const lng = getLng(lang);
  const unmappedCcdFieldErrors = applyCcdFieldErrorsToCya(
    form,
    summarySections?.sections,
    fieldErrors,
    t('ERRORS.ERROR', {lng}),
    t('ERRORS.ENTER_VALID_ANSWER_BEFORE_SUBMITTING', {lng}),
  );

  res.render(checkAnswersViewPath, {
    form,
    summarySections,
    unmappedCcdFieldErrors,
    pageTitle: 'PAGES.CHECK_YOUR_ANSWER.CLAIMANT_INTENT_PAGE_TITLE',
  });
}

claimantResponseCheckAnswersController.get(CLAIMANT_RESPONSE_CHECK_ANSWERS_URL,claimantResponsecheckYourAnswersGuard,
  (async (req: Request, res: Response, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const claim = await getClaimantResponseClaimById(claimId, req, true);
      const isClaimantRejectedDefendantOffer = claim?.claimantResponse?.hasPartAdmittedBeenAccepted?.option === YesNo.NO;
      const form = new GenericForm(new StatementOfTruthForm(isClaimantRejectedDefendantOffer));
      const isCarmApplicable = await isCarmEnabledForCase(claim.submittedDate);
      const isMintiApplicable = await isMintiEnabledForCase(claim.submittedDate);
      await renderView(<AppRequest>req, res, form, claim, isCarmApplicable, isMintiApplicable);
    } catch (error) {
      next(error);
    }
  }) as RequestHandler);

claimantResponseCheckAnswersController.post(CLAIMANT_RESPONSE_CHECK_ANSWERS_URL, (async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isClaimantRejectedDefendantOffer = req.body.isClaimantRejectedDefendantOffer === 'true';
    const form = new GenericForm(new StatementOfTruthForm(isClaimantRejectedDefendantOffer, req.body.type, true, req.body.directionsQuestionnaireSigned));
    await form.validate();
    const claimId = getRouteParam(req, 'id');
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim = await getClaimantResponseClaimById(claimId, req, true);
    const carmEnabled = await isCarmEnabledForCase(claim.submittedDate);
    const mintiEnabled = await isMintiEnabledForCase(claim.submittedDate);
    if (claim.claimantResponse?.directionQuestionnaire?.hearing && !claim.claimantResponse.directionQuestionnaire.hearing?.specificCourtLocation?.courtLocation) {
      form.errors = validateFields(new GenericForm<SpecificCourtLocation>(SpecificCourtLocation.fromObject(claim.claimantResponse.directionQuestionnaire.hearing?.specificCourtLocation as any)), form.errors);
    }
    form.errors = [
      ...form.errors,
      ...validateOtherWitnesses(claim.claimantResponse?.directionQuestionnaire?.witnesses?.otherWitnesses),
    ];
    if (form.hasErrors()) {
      const claim = await getClaimantResponseClaimById(claimId, req, true);
      await renderView(<AppRequest>req, res, form, claim, carmEnabled, mintiEnabled);
      return;
    }

    await saveStatementOfTruth(redisKey, form.model, <AppRequest>req);
    try {
      await submitClaimantResponse(<AppRequest>req);
      res.redirect(constructResponseUrlWithIdParams(claimId, CLAIMANT_RESPONSE_CONFIRMATION_URL));
    } catch (error) {
      if (isCallbackFieldValidationError(error)) {
        await renderView(<AppRequest>req, res, form, claim, carmEnabled, mintiEnabled, error.fieldErrors);
        return;
      }
      throw error;
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default claimantResponseCheckAnswersController;
const validateFields = (genericForm: GenericForm<any>, formErrors: ValidationError[]): ValidationError[] => {
  return [...formErrors, ...validator.validateSync(genericForm.model)];
};
