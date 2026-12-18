import {NextFunction, RequestHandler, Router} from 'express';
import {DASHBOARD_URL} from 'routes/features/dashboard/urls';
import {HEARING_FEE_CONFIRMATION_URL} from 'routes/features/caseProgression/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {FeeType} from 'form/models/helpWithFees/feeType';
import {t} from 'i18next';
import {generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {getRouteParam} from 'common/utils/routeParamUtils';

const payHearingFeeStartScreenViewPath = 'features/caseProgression/hearingFee/pay-hearing-fee-confirmation';
const payHearingFeeConfirmationController = Router();

const getHearingFeeConfirmationContent = (claimId: string, lng: string) => {
  return new PageSectionBuilder()
    .addTitle('PAGES.PAY_HEARING_FEE.CONFIRMATION_PAGE.WHAT_HAPPENS_NEXT')
    .addParagraph('PAGES.PAY_HEARING_FEE.CONFIRMATION_PAGE.YOU_WILL_RECEIVE')
    .addButton(t('COMMON.BUTTONS.GO_TO_ACCOUNT', {lng}), constructResponseUrlWithIdParams(claimId, DASHBOARD_URL)).build();
};

payHearingFeeConfirmationController.get(HEARING_FEE_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const redisClaimId = generateRedisKey(<AppRequest>req);
    const claim: Claim = await getCaseDataFromStore(redisClaimId);
    const claimId = getRouteParam(req, 'id');
    res.render(payHearingFeeStartScreenViewPath, {
      confirmationTitle : t(`PAGES.PAY_HEARING_FEE.CONFIRMATION_PAGE.CONFIRMATION_TITLE.${FeeType.HEARING}`, {lng}),
      referenceNumber: claim.caseProgression.helpFeeReferenceNumberForm.referenceNumber,
      confirmationContent: getHearingFeeConfirmationContent(claimId, lng),
      noCrumbs: true,
    });
  }catch (error) {
    next(error);
  }
}) as RequestHandler);

export default payHearingFeeConfirmationController;
