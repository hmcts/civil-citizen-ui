import { NextFunction, RequestHandler, Response, Router } from 'express';
import { AppRequest } from 'common/models/AppRequest';
import {
  BACK_URL,
  GA_RESPONSE_CHECK_ANSWERS_URL,
  GA_RESPONSE_CONFIRMATION_URL,
  GA_RESPONSE_VIEW_APPLICATION_URL,
} from 'routes/urls';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { StatementOfTruthForm } from 'common/models/generalApplication/statementOfTruthForm';
import { GenericForm } from 'common/form/models/genericForm';
import { Claim } from 'common/models/claim';
import { getCancelUrl } from 'services/features/generalApplication/generalApplicationService';
import { caseNumberPrettify } from 'common/utils/stringUtils';
import { getSummarySections } from 'services/features/generalApplication/response/checkAnswersResponseService';
import { t } from 'i18next';
import { getRespondToApplicationCaption, saveRespondentStatementOfTruth } from 'services/features/generalApplication/response/generalApplicationResponseService';
import { generateRedisKeyForGA } from 'modules/draft-store/draftStoreService';
import { getDraftGARespondentResponse } from 'services/features/generalApplication/response/generalApplicationResponseStoreService';
import { GaResponse } from 'common/models/generalApplication/response/gaResponse';
import { submitApplicationResponse } from 'services/features/generalApplication/response/submitApplicationResponse';
import {ApplicationTypeOption} from 'models/generalApplication/applicationType';
import {constructResponseUrlWithIdAndAppIdParams} from 'common/utils/urlFormatter';
import {QualifiedStatementOfTruth} from 'models/generalApplication/QualifiedStatementOfTruth';
import {getRouteParam} from 'common/utils/routeParamUtils';

const gaCheckAnswersResponseController = Router();
const viewPath = 'features/generalApplication/response/check-answers';

const hasApplicationTypes = (gaResponse: GaResponse): boolean => gaResponse?.generalApplicationType?.length > 0;

const redirectToViewApplication = (claimId: string, appId: string, res: Response): void =>
  res.redirect(constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONSE_VIEW_APPLICATION_URL));

async function renderView(claimId: string, claim: Claim, form: GenericForm<StatementOfTruthForm>, gaResponse: GaResponse, req: AppRequest, res: Response): Promise<void> {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const isBusiness = (claim.isClaimant() && claim.isClaimantBusiness()) || (claim.isDefendant() && claim.isBusiness());
  const backLinkUrl = BACK_URL;
  const appId = getRouteParam(req, 'appId');
  res.render(viewPath, {
    form,
    cancelUrl,
    backLinkUrl,
    isBusiness,
    headerTitle: getTitle(gaResponse.generalApplicationType, lang),
    claimIdPrettified: caseNumberPrettify(claimId),
    claim,
    summaryRows: getSummarySections(claimId, appId, gaResponse, lang),
  });
}

gaCheckAnswersResponseController.get(
  GA_RESPONSE_CHECK_ANSWERS_URL,
  async (req: AppRequest, res: Response, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const claim = await getClaimForGeneralApplication(claimId, req, true);
      const gaResponse = await getDraftGARespondentResponse(<AppRequest>req, generateRedisKeyForGA(req));
      if (!hasApplicationTypes(gaResponse)) {
        return redirectToViewApplication(claimId, getRouteParam(req, 'appId'), res);
      }
      const statementOfTruthForm = gaResponse.statementOfTruth || new StatementOfTruthForm();
      const form = new GenericForm(statementOfTruthForm);
      await renderView(claimId, claim, form, gaResponse, req, res);
    } catch (error) {
      next(error);
    }
  });

gaCheckAnswersResponseController.post(GA_RESPONSE_CHECK_ANSWERS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const appId = getRouteParam(req, 'appId');
    const gaResponse = await getDraftGARespondentResponse(<AppRequest>req, generateRedisKeyForGA(req));
    if (!hasApplicationTypes(gaResponse)) {
      return redirectToViewApplication(claimId, appId, res);
    }
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    let statementOfTruth;
    if ((claim.isClaimant() && claim.isClaimantBusiness()) || (claim.isDefendant() && claim.isBusiness())) {
      statementOfTruth = new QualifiedStatementOfTruth(req.body.signed, req.body.name, req.body.title);
    } else {
      statementOfTruth = new StatementOfTruthForm(req.body.signed, req.body.name);
    }
    const form = new GenericForm(statementOfTruth);
    await form.validate();

    if (form.hasErrors()) {
      await renderView(claimId, claim, form, gaResponse, req, res);
    } else {
      const redisKey = generateRedisKeyForGA(req);
      await saveRespondentStatementOfTruth(<AppRequest>req, redisKey, statementOfTruth);
      await submitApplicationResponse(req);
      res.redirect(constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONSE_CONFIRMATION_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

const getTitle = (generalAppTypes: ApplicationTypeOption[], lng: string) => {

  return (generalAppTypes.length == 1)
    ? getRespondToApplicationCaption(generalAppTypes, lng)
    : t('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.RESPOND_TO_AN_APPLICATION', {lng});
};
export default gaCheckAnswersResponseController;
