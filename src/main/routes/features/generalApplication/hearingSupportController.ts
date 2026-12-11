import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {
  BACK_URL,
  GA_HEARING_SUPPORT_URL,
  PAYING_FOR_APPLICATION_URL,
} from 'routes/urls';
import {GenericForm} from 'common/form/models/genericForm';
import {AppRequest} from 'common/models/AppRequest';
import {getCancelUrl, getDynamicHeaderForMultipleApplications, saveHearingSupport} from 'services/features/generalApplication/generalApplicationService';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {t} from 'i18next';
import {HearingSupport} from 'models/generalApplication/hearingSupport';
import {Claim} from 'models/claim';
import {
  constructResponseUrlWithIdParams,
  constructUrlWithIndex,
} from 'common/utils/urlFormatter';
import {queryParamNumber} from 'common/utils/requestUtils';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {interpreterUrl} from 'common/utils/externalURLs';
import {getRouteParam} from 'common/utils/routeParamUtils';

const hearingSupportController = Router();
const viewPath = 'features/generalApplication/hearing-support';

async function renderView(claimId: string, claim: Claim, form: GenericForm<HearingSupport>, res: Response, lng: string, index: number): Promise<void> {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const backLinkUrl = BACK_URL;
  const pageContent = getPageContent();
  res.render(viewPath, {
    form,
    cancelUrl,
    backLinkUrl,
    pageContent,
    headerTitle: getDynamicHeaderForMultipleApplications(claim),
    headingTitle: t('PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.TITLE', {lng}) });
}

hearingSupportController.get(GA_HEARING_SUPPORT_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const index  = queryParamNumber(req, 'index') ?? (claim.generalApplication?.applicationTypes?.length - 1 || 0);
    const hearingSupport = claim.generalApplication?.hearingSupport || new HearingSupport([]);
    const form = new GenericForm(hearingSupport);
    await renderView(claimId, claim, form, res, lng, index);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

hearingSupportController.post(GA_HEARING_SUPPORT_URL, (async (req: AppRequest | Request, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKey(<AppRequest>req);
    const index  = queryParamNumber(req, 'index') ?? (claim.generalApplication?.applicationTypes?.length - 1 || 0);
    const hearingSupport: HearingSupport = new HearingSupport(HearingSupport.convertToArray(req.body.requiredSupport),
      req.body.signLanguageContent, req.body.languageContent, req.body.otherContent);

    const form = new GenericForm(hearingSupport);
    await form.validate();
    if (form.hasErrors()) {
      await renderView(claimId, claim, form, res, lng, index);
    } else {
      await saveHearingSupport(<AppRequest>req, redisKey, hearingSupport);
      res.redirect(constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, PAYING_FOR_APPLICATION_URL), index));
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

export default hearingSupportController;
