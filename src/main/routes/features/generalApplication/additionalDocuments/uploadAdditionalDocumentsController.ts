import { GenericForm } from 'common/form/models/genericForm';
import { AppRequest } from 'common/models/AppRequest';
import { Claim } from 'common/models/claim';
import { NextFunction, RequestHandler, Response, Router } from 'express';
import {BACK_URL} from 'routes/urls';
import {
  GA_UPLOAD_ADDITIONAL_DOCUMENTS_CYA_URL,
  GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL,
} from 'routes/features/generalApplication/urls';
import { UploadAdditionalDocument } from 'common/models/generalApplication/UploadAdditionalDocument';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import { constructResponseUrlWithIdAndAppIdParams } from 'common/utils/urlFormatter';
import { getCancelUrl } from 'services/features/generalApplication/generalApplicationService';
import { getClaimDetailsById, getContinueWithoutDocumentsErrors, getSummaryList, removeSelectedDocument, uploadSelectedFile } from 'services/features/generalApplication/additionalDocumentService';
import {
  createMulterErrorMiddlewareForMultipleFiles,
  getFileUploadErrorsForSource,
  FILE_UPLOAD_SOURCE,
} from 'common/utils/fileUploadUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {handleMulterError} from 'services/features/generalApplication/uploadEvidenceDocumentService';
import {getDeleteFileTarget} from 'services/features/generalApplication/documentUpload/deleteUploadedGADocuments';

const uploadAdditionalDocumentsController = Router();

const viewPath = 'features/generalApplication/additionalDocuments/upload-additional-documents';
const multerMiddleware = createMulterErrorMiddlewareForMultipleFiles('selectedFile', 'uploadAdditionalDocumentsController');

const renderUploadPage = async (req: AppRequest, res: Response, claim: Claim, form: GenericForm<UploadAdditionalDocument>) => {
  const lng = req.query.lang ? req.query.lang : req.cookies.lang;
  const cancelUrl = await getCancelUrl(getRouteParam(req, 'id'), claim);
  const formattedSummary = getSummaryList(claim.generalApplication.uploadAdditionalDocuments, getRouteParam(req, 'id'), getRouteParam(req, 'appId'), lng);
  res.render(viewPath, { cancelUrl, backLinkUrl: BACK_URL, form, formattedSummary });
};

uploadAdditionalDocumentsController.get(GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claim = await getClaimDetailsById(req);
    const fileUploadErrors = getFileUploadErrorsForSource(req, FILE_UPLOAD_SOURCE.GA_ADDITIONAL_DOCUMENTS);
    const form = new GenericForm(new UploadAdditionalDocument(), fileUploadErrors?.length ? fileUploadErrors : undefined);
    await renderUploadPage(req, res, claim, form);
  } catch (err) {
    next(err);
  }
}) as RequestHandler);

uploadAdditionalDocumentsController.post(GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL, multerMiddleware, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const appId = getRouteParam(req, 'appId');
    const claimId = getRouteParam(req, 'id');
    const currentUrl = constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL);
    const claim = await getClaimDetailsById(req);
    const gaDetails = claim.generalApplication;

    if (handleMulterError(req, FILE_UPLOAD_SOURCE.GA_ADDITIONAL_DOCUMENTS)) {
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }

    const deleteFileTarget = getDeleteFileTarget(req.body.action);
    if (deleteFileTarget) {
      await removeSelectedDocument(req, generateRedisKey(req), claim, deleteFileTarget, req.session.user?.id);
      return res.redirect(currentUrl);
    }

    if (req.body.action === 'uploadButton') {
      await uploadSelectedFile(req, claim);
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }
    if (gaDetails.uploadAdditionalDocuments.length === 0) {
      const typedDocument = new UploadAdditionalDocument();
      typedDocument.typeOfDocument = req.body.typeOfDocument?.trim();
      return await renderUploadPage(req, res, claim, new GenericForm(typedDocument, getContinueWithoutDocumentsErrors(req.body.typeOfDocument)));
    }
    res.redirect(constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_ADDITIONAL_DOCUMENTS_CYA_URL));
  } catch (err) {
    next(err);
  }
}));

export default uploadAdditionalDocumentsController;
