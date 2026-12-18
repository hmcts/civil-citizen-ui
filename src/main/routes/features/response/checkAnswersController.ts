import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {
  CONFIRMATION_URL,
  RESPONSE_CHECK_ANSWERS_URL,
  RESPONSE_INCOMPLETE_SUBMISSION_URL,
} from 'routes/features/response/urls';
import {
  getStatementOfTruth,
  getSummarySections,
  saveStatementOfTruth,
} from 'services/features/response/checkAnswers/checkAnswersService';
import {GenericForm} from 'form/models/genericForm';
import {deleteDraftClaimFromStore, generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getStashedClaimOrFromStore} from 'common/utils/claimRequestLocals';
import {StatementOfTruthForm} from 'form/models/statementOfTruth/statementOfTruthForm';
import {Claim} from 'models/claim';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {QualifiedStatementOfTruth} from 'form/models/statementOfTruth/qualifiedStatementOfTruth';
import {AllResponseTasksCompletedGuard} from 'routes/guards/allResponseTasksCompletedGuard';
import {submitResponse} from 'services/features/response/submission/submitResponse';
import {AppRequest} from 'models/AppRequest';
import {SignatureType} from 'models/signatureType';
import {isFirstTimeInPCQ} from 'routes/guards/pcqGuard';
import {isMintiEnabledForCase, isCarmEnabledForCase} from '../../../app/auth/launchdarkly/launchDarklyClient';
import {ValidationError, Validator} from 'class-validator';
import {SpecificCourtLocation} from 'models/directionsQuestionnaire/hearing/specificCourtLocation';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {validateOtherWitnesses} from 'services/features/directionsQuestionnaire/otherWitnessesService';
import {validateCourtOrders} from 'services/features/response/statementOfMeans/courtOrders/courtOrdersService';
import {
  CcdFieldError,
  isCallbackFieldValidationError,
} from 'client/common/error/callbackError';
import {applyCcdFieldErrorsToCya} from 'common/utils/checkYourAnswer/ccdFieldErrorsOnCya';
import {t} from 'i18next';
import {getLng} from 'common/utils/languageToggleUtils';

const checkAnswersViewPath = 'features/response/check-answers';
const validator = new Validator();
const checkAnswersController = Router();

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('checkAnswersController');

function renderView(
  req: Request,
  res: Response,
  form: GenericForm<StatementOfTruthForm> | GenericForm<QualifiedStatementOfTruth>,
  claim: Claim,
  carmApplicable = false,
  mintiApplicable = false,
  fieldErrors: CcdFieldError[] = [],
) {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const claimId = getRouteParam(req, 'id');
  const summarySections = getSummarySections(claimId, claim, lang, carmApplicable, mintiApplicable);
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
  });
}

checkAnswersController.get(RESPONSE_CHECK_ANSWERS_URL,
  [AllResponseTasksCompletedGuard.apply(RESPONSE_INCOMPLETE_SUBMISSION_URL),
    isFirstTimeInPCQ],
  (async (req: Request, res: Response, next: NextFunction) => {
    try {
      const claim = await getStashedClaimOrFromStore(req);
      const carmApplicable = await isCarmEnabledForCase(claim.submittedDate);
      const mintiApplicable = await isMintiEnabledForCase(claim.submittedDate);
      const form = new GenericForm(getStatementOfTruth(claim));
      renderView(req, res, form, claim, carmApplicable, mintiApplicable);
    } catch (error) {
      logger.error(`Error when getting check your answers -  ${error.message}`);
      next(error);
    }
  }) as RequestHandler);

checkAnswersController.post(RESPONSE_CHECK_ANSWERS_URL, (async (req: Request, res: Response, next: NextFunction) => {
  try {
    const isFullAmountRejected = (req.body.isFullAmountRejected === 'true');
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim = await getCaseDataFromStore(redisKey);
    const carmApplicable = await isCarmEnabledForCase(claim.submittedDate);
    const mintiApplicable = await isMintiEnabledForCase(claim.submittedDate);
    const form = new GenericForm((req.body.type === SignatureType.QUALIFIED)
      ? new QualifiedStatementOfTruth(isFullAmountRejected, req.body.signed, req.body.directionsQuestionnaireSigned, req.body.signerName, req.body.signerRole)
      : new StatementOfTruthForm(isFullAmountRejected, req.body.type, req.body.signed, req.body.directionsQuestionnaireSigned));
    await form.validate();

    if (claim?.directionQuestionnaire?.hearing && !claim.directionQuestionnaire.hearing?.specificCourtLocation?.courtLocation) {
      form.errors = validateFields(new GenericForm<SpecificCourtLocation>(SpecificCourtLocation.fromObject(claim.directionQuestionnaire.hearing?.specificCourtLocation as any)), form.errors);
    }
    form.errors = [
      ...form.errors,
      ...validateOtherWitnesses(claim.directionQuestionnaire?.witnesses?.otherWitnesses),
      ...validateCourtOrders(claim?.statementOfMeans?.courtOrders),
    ];
    if (form.hasErrors()) {
      const claimId = getRouteParam(req, 'id');
      logger.info(`form has error -  ${claimId}`);
      renderView(req, res, form, claim, carmApplicable, mintiApplicable);
      return;
    }

    logger.info('form has no error');
    await saveStatementOfTruth(redisKey, form.model);
    try {
      await submitResponse(<AppRequest>req);
      await deleteDraftClaimFromStore(redisKey);
      const claimId = getRouteParam(req, 'id');
      res.redirect(constructResponseUrlWithIdParams(claimId, CONFIRMATION_URL));
    } catch (error) {
      if (isCallbackFieldValidationError(error)) {
        renderView(req, res, form, claim, carmApplicable, mintiApplicable, error.fieldErrors);
        return;
      }
      throw error;
    }
  } catch (error) {
    logger.error(`Error when posting check your answers -  ${error.message}`);
    next(error);
  }
}) as RequestHandler);

export default checkAnswersController;

const validateFields = (genericForm: GenericForm<any>, formErrors: ValidationError[]): ValidationError[] => {
  return [...formErrors, ...validator.validateSync(genericForm.model)];
};
