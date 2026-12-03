import { NextFunction, RequestHandler, Response, Router } from 'express';
import {
  BACK_URL,
  GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_CYA_URL,
  GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL,
} from 'routes/urls';
import { AppRequest } from 'models/AppRequest';
import { GenericForm } from 'form/models/genericForm';
import { Claim } from 'models/claim';
import { getCancelUrl } from 'services/features/generalApplication/generalApplicationService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { constructResponseUrlWithIdAndAppIdParams } from 'common/utils/urlFormatter';
import { generateRedisKeyForGA } from 'modules/draft-store/draftStoreService';
import { UploadGAFiles } from 'models/generalApplication/uploadGAFiles';
import { summarySection, SummarySection } from 'models/summaryList/summarySections';
import { getGADocumentsFromDraftStore } from 'modules/draft-store/draftGADocumentService';
import {
  removeSelectedDocument,
  uploadSelectedFile,
} from 'services/features/generalApplication/documentUpload/uploadDocumentsService';
import { getSummaryList } from 'services/features/generalApplication/writtenRepresentation/writtenRepresentationDocsService';
import {
  createMulterErrorMiddlewareForSingleField,
  createUploadOneFileError,
  getFileUploadErrorsForSource,
  FILE_UPLOAD_SOURCE,
} from 'common/utils/fileUploadUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {handleMulterError} from 'services/features/generalApplication/uploadEvidenceDocumentService';

const uploadDocumentsForRequestWrittenRepresentation = Router();
const viewPath = 'features/generalApplication/additionalInfoUpload/upload-documents';
const multerMiddleware = createMulterErrorMiddlewareForSingleField('selectedFile', 'uploadDocumentsForRequestWrittenRepresentation');

async function renderView(form: GenericForm<UploadGAFiles>, claim: Claim, claimId: string, gaId: string, res: Response, formattedSummary: SummarySection): Promise<void> {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const currentUrl = constructResponseUrlWithIdAndAppIdParams(claimId, gaId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL);
  const backLinkUrl = BACK_URL;
  res.render(viewPath, {
    form,
    formattedSummary,
    cancelUrl,
    backLinkUrl,
    headerTitle: 'PAGES.GENERAL_APPLICATION.UPLOAD_MORE_INFO_DOCUMENTS.PAGE_TITLE_TO_UPLOAD',
    currentUrl,
  });
}

uploadDocumentsForRequestWrittenRepresentation.get(GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const appId = getRouteParam(req, 'appId');
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKeyForGA(req);
    const uploadDocuments = new UploadGAFiles();
    let form = new GenericForm(uploadDocuments);
    const formattedSummary = summarySection({ title: '', summaryRows: [] });
    const fileUploadErrors = getFileUploadErrorsForSource(req, FILE_UPLOAD_SOURCE.GA_WRITTEN_REPRESENTATION);
    if (fileUploadErrors?.length) {
      form = new GenericForm(uploadDocuments, fileUploadErrors);
    }
    if (req.query?.id) {
      await removeSelectedDocument(<AppRequest>req, redisKey, Number(req.query.id) - 1);
      const currentUrl = constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL);
      const redirectUrl = req.query?.lang ? `${currentUrl}?lang=${req.query.lang}` : currentUrl;
      return res.redirect(redirectUrl);
    }
    await getSummaryList(<AppRequest>req, formattedSummary, redisKey, constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL));
    await renderView(form, claim, claimId, appId, res, formattedSummary);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

uploadDocumentsForRequestWrittenRepresentation.post(GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL, multerMiddleware, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const appId = getRouteParam(req, 'appId');
    const claimId = getRouteParam(req, 'id');
    const uploadedDocuments = await getGADocumentsFromDraftStore(<AppRequest>req, generateRedisKeyForGA(req));
    const currentUrl = constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL);

    if (handleMulterError(req, FILE_UPLOAD_SOURCE.GA_WRITTEN_REPRESENTATION)) {
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }

    if (req.body.action === 'uploadButton') {
      await uploadSelectedFile(req, FILE_UPLOAD_SOURCE.GA_WRITTEN_REPRESENTATION);
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }
    const uploadDoc = new UploadGAFiles();
    const form = new GenericForm(uploadDoc);
    form.validateSync();
    if (form.hasFieldError('fileUpload') && uploadedDocuments?.length === 0) {
      req.session.fileUpload = JSON.stringify(createUploadOneFileError());
      req.session.fileUploadSource = FILE_UPLOAD_SOURCE.GA_WRITTEN_REPRESENTATION;
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    } else {
      res.redirect(constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_CYA_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default uploadDocumentsForRequestWrittenRepresentation;
