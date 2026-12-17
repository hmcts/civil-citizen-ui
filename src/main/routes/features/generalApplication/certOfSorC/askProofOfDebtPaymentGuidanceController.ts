import {NextFunction, RequestHandler, Response, Router} from 'express';
import {
  BACK_URL, COSC_FINAL_PAYMENT_DATE_URL,
  GA_ASK_PROOF_OF_DEBT_PAYMENT_GUIDANCE_URL,
} from 'routes/urls';
import {AppRequest} from 'common/models/AppRequest';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {getCancelUrl} from 'services/features/generalApplication/generalApplicationService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {gaApplicationFeeDetails} from 'services/features/generalApplication/feeDetailsService';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {toGeneralApplication} from 'models/generalApplication/GeneralApplication';
import {
  ApplicationType,
  ApplicationTypeOption,
  hasDuplicateApplicationType,
  hasInvalidApplicationType,
} from 'models/generalApplication/applicationType';
import {getRouteParam} from 'common/utils/routeParamUtils';

const askProofOfDebtPaymentGuidanceController = Router();
const viewPath = 'features/generalApplication/certOfSorC/ask-proof-debtPayment-guidance';

askProofOfDebtPaymentGuidanceController.get(GA_ASK_PROOF_OF_DEBT_PAYMENT_GUIDANCE_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const cancelUrl = await getCancelUrl(claimId, claim);
    let backLinkUrl = BACK_URL;

    const applicationTypes = claim.generalApplication?.applicationTypes;
    if (!applicationTypes?.length || hasInvalidApplicationType(applicationTypes) || hasDuplicateApplicationType(applicationTypes)) {
      claim.generalApplication = toGeneralApplication(claim.generalApplication);
      claim.generalApplication.applicationTypes = [
        new ApplicationType(ApplicationTypeOption.CONFIRM_CCJ_DEBT_PAID),
      ];
      backLinkUrl = cancelUrl;
    }

    const gaFeeData = await gaApplicationFeeDetails(claim, req);
    const applicationFee = convertToPoundsFilter(gaFeeData?.calculatedAmountInPence);
    const nextPageUrl = constructResponseUrlWithIdParams(claimId, COSC_FINAL_PAYMENT_DATE_URL);

    res.render(viewPath, { cancelUrl, backLinkUrl, nextPageUrl, applicationFee});
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default askProofOfDebtPaymentGuidanceController;
