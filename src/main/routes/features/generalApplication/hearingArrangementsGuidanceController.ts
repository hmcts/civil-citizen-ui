import {NextFunction, RequestHandler, Response, Router} from 'express';

import {
  BACK_URL,
  GA_HEARING_ARRANGEMENT_URL,
  GA_HEARING_ARRANGEMENTS_GUIDANCE_URL,
} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import { getDynamicHeaderForMultipleApplications } from 'services/features/generalApplication/generalApplicationService';
import {getCancelUrl} from 'services/features/generalApplication/generalApplicationService';
import {queryParamNumber} from 'common/utils/requestUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';

const hearingArrangementsGuidanceController = Router();
const viewPath = 'features/generalApplication/hearing_arrangements_guidance';

hearingArrangementsGuidanceController.get(GA_HEARING_ARRANGEMENTS_GUIDANCE_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  const claimId = getRouteParam(req, 'id');
  const claim = await getClaimForGeneralApplication(claimId, req, true);
  const index  = queryParamNumber(req, 'index');
  const backLinkUrl = BACK_URL;
  const headerTitle = getDynamicHeaderForMultipleApplications(claim);

  const nextPageUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_HEARING_ARRANGEMENT_URL), index);
  const cancelUrl = await getCancelUrl(claimId, claim);
  try {
    res.render(viewPath, {claimId, headerTitle, backLinkUrl, nextPageUrl, cancelUrl});
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default hearingArrangementsGuidanceController;
