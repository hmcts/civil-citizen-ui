import {NextFunction, RequestHandler, Response, Router} from 'express';
import {BACK_URL, GA_CHECK_ANSWERS_URL, PAYING_FOR_APPLICATION_URL} from 'routes/urls';
import {AppRequest} from 'common/models/AppRequest';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {getCancelUrl, getDynamicHeaderForMultipleApplications} from 'services/features/generalApplication/generalApplicationService';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import { gaApplicationFeeDetails } from 'services/features/generalApplication/feeDetailsService';
import {queryParamNumber} from 'common/utils/requestUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';

const payingForApplicationController = Router();
const viewPath = 'features/generalApplication/paying-for-application';

payingForApplicationController.get(PAYING_FOR_APPLICATION_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const index  = queryParamNumber(req, 'index');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const cancelUrl = await getCancelUrl(claimId, claim);
    const headerTitle = getDynamicHeaderForMultipleApplications(claim);
    const gaFeeData = await gaApplicationFeeDetails(claim, req);
    const applicationFee = convertToPoundsFilter(gaFeeData?.calculatedAmountInPence);
    const nextPageUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_CHECK_ANSWERS_URL), index);
    const backLinkUrl = BACK_URL;
    res.render(viewPath, { applicationFee, cancelUrl, backLinkUrl, headerTitle, nextPageUrl});

  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default payingForApplicationController;
