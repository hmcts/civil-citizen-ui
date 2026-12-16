import {RequestHandler, Response, Router} from 'express';
import {DASHBOARD_CLAIMANT_URL} from 'routes/features/dashboard/urls';
import {GA_APPLY_HELP_WITH_FEES, GA_APPLY_HELP_WITH_FEES_START} from 'routes/features/generalApplication/urls';
import {constructResponseUrlWithIdAndAppIdParams, constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {AppRequest} from 'models/AppRequest';
import {getApplicationFeeContentPageDetails} from 'services/features/generalApplication/applicationFee/helpWithApplicationFeeContent';
import {getRouteParam} from 'common/utils/routeParamUtils';

const applyHelpWithFeeViewPath  = 'features/generalApplication/applicationFee/help-with-application-fee-content';
const helpWithFeesContentController: Router = Router();

helpWithFeesContentController.get(GA_APPLY_HELP_WITH_FEES_START, (async (req: AppRequest, res: Response) => {
  const claimId = getRouteParam(req, 'id');
  const genAppId = getRouteParam(req, 'appId');
  const isAdditionalFeeType = req.query.additionalFeeTypeFlag === 'true';
  const redirectUrl = constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL);
  const backLinkUrl = constructResponseUrlWithIdAndAppIdParams(claimId, genAppId, GA_APPLY_HELP_WITH_FEES +'?additionalFeeTypeFlag='+ isAdditionalFeeType);
  res.render(applyHelpWithFeeViewPath,
    {
      backLinkUrl,
      redirectUrl,
      applyHelpWithFeeContents: getApplicationFeeContentPageDetails(claimId, isAdditionalFeeType, genAppId),
    });
}) as RequestHandler);

export default helpWithFeesContentController;
