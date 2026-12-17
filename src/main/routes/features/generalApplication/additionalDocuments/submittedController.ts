import { AppRequest } from 'common/models/AppRequest';
import { NextFunction, RequestHandler, Response, Router } from 'express';
import { deleteDraftClaimFromStore, generateRedisKey } from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { GA_UPLOAD_ADDITIONAL_DOCUMENTS_SUBMITTED_URL } from 'routes/urls';
import { getContentForBody, getContentForCloseButton, getContentForPanel } from 'services/features/generalApplication/additionalDocumentService';
import { getCancelUrl } from 'services/features/generalApplication/generalApplicationService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const additionalDocSubmittedController = Router();
const viewPath = 'features/generalApplication/additionalDocuments/submitted';

additionalDocSubmittedController.get(GA_UPLOAD_ADDITIONAL_DOCUMENTS_SUBMITTED_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKey(req);
    await deleteDraftClaimFromStore(redisKey);
    res.render(viewPath, {
      gaPaymentSuccessfulPanel: getContentForPanel(lng),
      gaPaymentSuccessfulBody: getContentForBody(lng),
      gaPaymentSuccessfulButton: getContentForCloseButton(await getCancelUrl(claimId, claim)),
    });
  } catch (err) {
    next(err);
  }
}) as RequestHandler);

export default additionalDocSubmittedController;