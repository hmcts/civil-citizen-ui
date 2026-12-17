import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {
  BACK_URL,
  GA_RESPONSE_CHECK_ANSWERS_URL,
  GA_RESPONSE_HEARING_SUPPORT_URL,
} from 'routes/urls';
import {GenericForm} from 'common/form/models/genericForm';
import {AppRequest} from 'common/models/AppRequest';
import {getCancelUrl} from 'services/features/generalApplication/generalApplicationService';
import {generateRedisKeyForGA} from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {HearingSupport} from 'models/generalApplication/hearingSupport';
import {Claim} from 'models/claim';
import {
  getHearingSupportCaption,
  getRespondToApplicationCaption,
  saveRespondentHearingSupport,
} from 'services/features/generalApplication/response/generalApplicationResponseService';
import {
  getDraftGARespondentResponse,
} from 'services/features/generalApplication/response/generalApplicationResponseStoreService';
import {constructResponseUrlWithIdAndAppIdParams} from 'common/utils/urlFormatter';
import {GaResponse} from 'models/generalApplication/response/gaResponse';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {interpreterUrl} from 'common/utils/externalURLs';
import {getRouteParam} from 'common/utils/routeParamUtils';

const hearingSupportResponseController = Router();
const viewPath = 'features/generalApplication/hearing-support';

async function renderView(gaResponse: GaResponse, claim: Claim, form: GenericForm<HearingSupport>, req: AppRequest | Request, res: Response): Promise<void> {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const headerTitle = getRespondToApplicationCaption(gaResponse.generalApplicationType, lang);
  const claimId = getRouteParam(req, 'id');
  const cancelUrl = await getCancelUrl(claimId, claim);
  const backLinkUrl = BACK_URL;
  const headingTitle = getHearingSupportCaption(lang);
  const pageContent = getPageContent();
  res.render(viewPath, { form, cancelUrl, backLinkUrl, pageContent, headerTitle, headingTitle });
}

hearingSupportResponseController.get(GA_RESPONSE_HEARING_SUPPORT_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const gaResponse = await getDraftGARespondentResponse(<AppRequest>req, generateRedisKeyForGA(req));
    const hearingSupport = gaResponse?.hearingSupport || new HearingSupport([]);
    const form = new GenericForm(hearingSupport);
    await renderView(gaResponse, claim, form, req, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

hearingSupportResponseController.post(GA_RESPONSE_HEARING_SUPPORT_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const hearingSupport: HearingSupport = new HearingSupport(HearingSupport.convertToArray(req.body.requiredSupport),
      req.body.signLanguageContent, req.body.languageContent, req.body.otherContent);

    const form = new GenericForm(hearingSupport);
    await form.validate();
    if (form.hasErrors()) {
      const gaResponse = await getDraftGARespondentResponse(<AppRequest>req, generateRedisKeyForGA(req));
      await renderView(gaResponse, claim, form, req, res);
    } else {
      await saveRespondentHearingSupport(<AppRequest>req, generateRedisKeyForGA(req), hearingSupport);
      const appId = getRouteParam(req, 'appId');
      res.redirect(constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONSE_CHECK_ANSWERS_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export const getPageContent = () => {
  return new PageSectionBuilder()
    .addParagraph('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.IF_YOU_NEED',null, 'govuk-!-font-weight-bold')
    .addParagraph('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.NEED_TO_ARRANGE')
    .addParagraph('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.NOT_ABLE')
    .addParagraph('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.ARRANGING_OWN')
    .addFullStopLink('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.GET_INTERPRETER', interpreterUrl, 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.FIND_OUT', null, null, true)
    .addParagraph(null, null)
    .build();
};

export default hearingSupportResponseController;
