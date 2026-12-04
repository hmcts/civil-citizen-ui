import { AppRequest } from 'common/models/AppRequest';
import { NextFunction, RequestHandler, Response, Router } from 'express';
import { generateRedisKeyForGA } from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  GA_UPLOAD_DOCUMENT_FOR_ADDITIONAL_INFO_CONFIRMATION_URL,
  GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_SUBMITTED_URL,
} from 'routes/urls';
import {
  getConfirmationContent,
} from 'services/features/generalApplication/additionalInfoUpload/uploadDocumentsForReqMoreInfoService';
import {t} from 'i18next';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {deleteGADocumentsFromDraftStore} from 'modules/draft-store/draftGADocumentService';

const moreInfoSubmittedConfirmationController = Router();
const viewPath = 'features/generalApplication/additionalInfoUpload/confirmation-screen';

moreInfoSubmittedConfirmationController.get([GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_SUBMITTED_URL,GA_UPLOAD_DOCUMENT_FOR_ADDITIONAL_INFO_CONFIRMATION_URL], (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKeyForGA(req);
    await deleteGADocumentsFromDraftStore(<AppRequest>req, redisKey);
    res.render(viewPath, {
      confirmationTitle : t('PAGES.GENERAL_APPLICATION.UPLOAD_MORE_INFO_DOCUMENTS.CONFIRMATION_PAGE_TITLE', {lng}),
      confirmationContent: await getConfirmationContent(claimId, claim, lng),
    });
  } catch (err) {
    next(err);
  }
}) as RequestHandler);

export default moreInfoSubmittedConfirmationController;
