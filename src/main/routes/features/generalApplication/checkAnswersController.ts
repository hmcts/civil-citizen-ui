import {NextFunction, RequestHandler, Response, Router} from 'express';

import {
  GA_CHECK_ANSWERS_URL,
  GA_APPLICATION_COSTS_URL,
  GENERAL_APPLICATION_CONFIRM_URL,
  GA_APPLICATION_SUBMITTED_URL, BACK_URL,
} from 'routes/urls';
import {GenericForm} from 'common/form/models/genericForm';
import {AppRequest} from 'common/models/AppRequest';
import {getCancelUrl, getDynamicHeaderForMultipleApplications, saveStatementOfTruth} from 'services/features/generalApplication/generalApplicationService';
import {deleteDraftClaimFromStore, generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {Claim} from 'models/claim';
import {caseNumberPrettify} from 'common/utils/stringUtils';
import {getSummaryCardSections, getSummarySections} from 'services/features/generalApplication/checkAnswers/checkAnswersService';
import {StatementOfTruthForm} from 'models/generalApplication/statementOfTruthForm';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {submitApplication} from 'services/features/generalApplication/submitApplication';
import {checkYourAnswersGAGuard} from 'routes/guards/checkYourAnswersGAGuard';
import {getNumberOfDaysBetweenTwoDays} from 'common/utils/dateUtils';
import {ApplicationTypeOption} from 'models/generalApplication/applicationType';
import {applicationFeeInPounds} from 'services/features/generalApplication/applicationFeeAmount';
import {YesNo} from 'form/models/yesNo';
import {QualifiedStatementOfTruth} from 'models/generalApplication/QualifiedStatementOfTruth';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {
  CcdFieldError,
  isCallbackFieldValidationError,
} from 'client/common/error/callbackError';
import {
  applyCcdFieldErrorsToForm,
  applyCcdFieldErrorsToSummaryRows,
} from 'common/utils/checkYourAnswer/ccdFieldErrorsOnCya';
import {FormValidationError} from 'common/form/validationErrors/formValidationError';
import {t} from 'i18next';
import {getLng} from 'common/utils/languageToggleUtils';

const gaCheckAnswersController = Router();
const viewPath = 'features/generalApplication/check-answers';
const GA_SOT_ROLE_FIELD_ID = 'generalAppStatementOfTruth.role';
const GA_SOT_TITLE_PROPERTY = 'title';

function isGaStatementOfTruthRoleField(fieldId: string): boolean {
  return fieldId === GA_SOT_ROLE_FIELD_ID || fieldId.endsWith(`.${GA_SOT_ROLE_FIELD_ID}`);
}

function applyGaStatementOfTruthRoleErrorsToTitle(
  form: GenericForm<StatementOfTruthForm>,
  fieldErrors: CcdFieldError[],
): void {
  const roleErrors = fieldErrors.filter(fieldError => isGaStatementOfTruthRoleField(fieldError.id));
  if (!roleErrors.length) {
    return;
  }
  form.errors = form.errors ?? [];
  for (const _roleError of roleErrors) {
    form.errors.push(new FormValidationError({
      property: GA_SOT_TITLE_PROPERTY,
      constraints: {ccdFieldError: 'ERRORS.ENTER_VALID_ANSWER_BEFORE_SUBMITTING'},
    }));
  }
}

async function renderView(
  claimId: string,
  claim: Claim,
  form: GenericForm<StatementOfTruthForm>,
  req: AppRequest,
  res: Response,
  fieldErrors: CcdFieldError[] = [],
): Promise<void> {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const claimIdPrettified = caseNumberPrettify(claimId);
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const applicationTypeCards = getSummaryCardSections(claimId, claim, lang);
  const summaryRows = getSummarySections(claimId, claim, lang);
  const lng = getLng(lang);
  const displayMessage = t('ERRORS.ENTER_VALID_ANSWER_BEFORE_SUBMITTING', {lng});
  const errorLabel = t('ERRORS.ERROR', {lng});
  const summaryFieldErrors = fieldErrors.filter(fieldError => !isGaStatementOfTruthRoleField(fieldError.id));
  const cardRows = applicationTypeCards?.flatMap(card => card.rows ?? []) ?? [];
  const cyaRows = [...(summaryRows ?? []), ...cardRows];
  applyCcdFieldErrorsToForm(form, summaryFieldErrors, cyaRows);
  applyGaStatementOfTruthRoleErrorsToTitle(form, fieldErrors);
  const unmappedCcdFieldErrors = applyCcdFieldErrorsToSummaryRows(
    cyaRows,
    summaryFieldErrors,
    errorLabel,
    displayMessage,
  );
  const headerTitle = getDynamicHeaderForMultipleApplications(claim);
  const isBusiness = (claim.isClaimant() && claim.isClaimantBusiness()) || (claim.isDefendant() && claim.isBusiness());
  const backLinkUrl = BACK_URL;
  res.render(viewPath, {
    form, cancelUrl, backLinkUrl, headerTitle, claimIdPrettified, claim, applicationTypeCards, summaryRows, isBusiness,
    unmappedCcdFieldErrors,
  });
}

gaCheckAnswersController.get(GA_CHECK_ANSWERS_URL, checkYourAnswersGAGuard, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const statementOfTruthForm = claim.generalApplication?.statementOfTruth || new StatementOfTruthForm();
    const form = new GenericForm(statementOfTruthForm);
    await renderView(claimId, claim, form, req, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

gaCheckAnswersController.post(GA_CHECK_ANSWERS_URL, checkYourAnswersGAGuard, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKey(<AppRequest>req);
    let statementOfTruth: StatementOfTruthForm | QualifiedStatementOfTruth;
    if ((claim.isClaimant() && claim.isClaimantBusiness()) || (claim.isDefendant() && claim.isBusiness())) {
      statementOfTruth = new QualifiedStatementOfTruth(req.body.signed, req.body.name, req.body.title);
    } else {
      statementOfTruth = new StatementOfTruthForm(req.body.signed, req.body.name);

    }
    const form = new GenericForm(statementOfTruth);
    await form.validate();
    if (form.hasErrors()) {
      await renderView(claimId, claim, form, req, res);
      return;
    }

    const applicationFee = applicationFeeInPounds(claim.generalApplication?.applicationFee);
    if (applicationFee === undefined) {
      return res.redirect(constructResponseUrlWithIdParams(claimId, GA_APPLICATION_COSTS_URL));
    }

    await saveStatementOfTruth(<AppRequest>req, redisKey, statementOfTruth);
    try {
      const claimResponse = await submitApplication(req);
      const genApps = claimResponse.generalApplications;
      const genAppId = genApps ? genApps[genApps.length - 1].id : undefined;
      await deleteDraftClaimFromStore(redisKey);
      res.redirect(getRedirectUrl(claimId, claim, applicationFee,genAppId));
    } catch (error) {
      if (isCallbackFieldValidationError(error)) {
        await renderView(claimId, claim, form, req, res, error.fieldErrors);
        return;
      }
      throw error;
    }
  } catch (error) {
    next(error);
    return;
  }
}) as RequestHandler);

function getRedirectUrl(claimId: string, claim: Claim, applicationFee: string,genAppId: string ): string {
  if (claim.generalApplication?.applicationTypes?.length === 1 && claim.generalApplication.applicationTypes[0].option === ApplicationTypeOption.ADJOURN_HEARING
    && isWithConsent(claim)
    && hearingMoreThan14DaysInFuture(claim)) {
    return constructResponseUrlWithIdParams(claimId, GA_APPLICATION_SUBMITTED_URL);
  } else {
    return constructResponseUrlWithIdParams(claimId, GENERAL_APPLICATION_CONFIRM_URL)+ '?appFee='+ applicationFee + `&id=${genAppId}`;
  }
}

function isWithConsent(claim: Claim): boolean {
  return claim.generalApplication?.agreementFromOtherParty === YesNo.YES;
}

function hearingMoreThan14DaysInFuture(claim: Claim): boolean {
  const today = new Date();
  const hearingDate = claim.caseProgressionHearing?.hearingDate;
  const future = hearingDate && getNumberOfDaysBetweenTwoDays(today, hearingDate) > 14;
  return future;
}

export default gaCheckAnswersController;
