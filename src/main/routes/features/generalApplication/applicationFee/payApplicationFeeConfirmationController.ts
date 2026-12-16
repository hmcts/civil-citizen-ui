import {NextFunction, RequestHandler, Router} from 'express';
import {DASHBOARD_CLAIMANT_URL} from 'routes/features/dashboard/urls';
import {GA_APPLICATION_FEE_CONFIRMATION_URL} from 'routes/features/generalApplication/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {t} from 'i18next';
import {deleteDraftClaimFromStore, generateRedisKeyForGA} from 'modules/draft-store/draftStoreService';
import {AppRequest} from 'models/AppRequest';
import {getDraftGAHWFDetails} from 'modules/draft-store/gaHwFeesDraftStore';
import {getRouteParam} from 'common/utils/routeParamUtils';

const payFeeConfirmationScreenViewPath = 'features/generalApplication/applicationFee/pay-application-fee-confirmation';
const payApplicationFeeConfirmationController = Router();

const getApplicationFeeConfirmationContent = (claimId: string, lng: string, isAdditionalFeeType: boolean) => {
  const pageSectionBuilder = new PageSectionBuilder()
    .addTitle('PAGES.PAY_HEARING_FEE.CONFIRMATION_PAGE.WHAT_HAPPENS_NEXT')
    .addParagraph('PAGES.PAY_HEARING_FEE.CONFIRMATION_PAGE.YOU_WILL_RECEIVE');

  if (!isAdditionalFeeType) {
    pageSectionBuilder.addParagraph('COMMON.IF_NECESSARY_DOCUMENTS');
  }
  pageSectionBuilder.addButton(t('COMMON.BUTTONS.CLOSE_AND_RETURN_TO_CASE_OVERVIEW', {lng}), constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL));
  return pageSectionBuilder.build();
};

payApplicationFeeConfirmationController.get(GA_APPLICATION_FEE_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const isAdditionalFeeType = req.query.additionalFeeTypeFlag === 'true';
    const gaHwFDetails = await getDraftGAHWFDetails(generateRedisKeyForGA(<AppRequest>req));
    const claimId = getRouteParam(req, 'id');
    await deleteDraftClaimFromStore(generateRedisKeyForGA(<AppRequest>req));
    res.render(payFeeConfirmationScreenViewPath, {
      confirmationTitle : isAdditionalFeeType ? t('PAGES.GENERAL_APPLICATION.APPLY_HELP_WITH_FEE.CONFIRMATION_ADDITIONAL_TITLE', {lng}):t('PAGES.GENERAL_APPLICATION.APPLY_HELP_WITH_FEE.CONFIRMATION_TITLE', {lng}),
      referenceNumber: gaHwFDetails.helpFeeReferenceNumberForm?.referenceNumber,
      confirmationContent: getApplicationFeeConfirmationContent(claimId, lng, isAdditionalFeeType),
    });
  }catch (error) {
    next(error);
  }
}) as RequestHandler);

export default payApplicationFeeConfirmationController;
