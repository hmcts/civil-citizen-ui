import {NextFunction, RequestHandler, Response, Router} from 'express';
import {
  GA_HEARING_ARRANGEMENTS_GUIDANCE_URL,
  GA_UPLOAD_DOCUMENTS_URL, GA_UPLOAD_DOCUMENTS_COSC_URL, GA_CHECK_YOUR_ANSWERS_COSC_URL,
  BACK_URL,
} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {GenericForm} from 'form/models/genericForm';
import {Claim} from 'models/claim';
import {
  getCancelUrl,
  getDynamicHeaderForMultipleApplications,
  isConfirmYouPaidCCJAppType,
} from 'services/features/generalApplication/generalApplicationService';
import {getClaimForGeneralApplication, getStoredGeneralApplicationClaim} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {
  getSummaryList,
  removeSelectedDocument, uploadSelectedFile,
} from 'services/features/generalApplication/uploadEvidenceDocumentService';
import {summarySection, SummarySection} from 'models/summaryList/summarySections';
import {queryParamNumber} from 'common/utils/requestUtils';
import {
  createMulterErrorMiddlewareForSingleField,
  createUploadOneFileError,
  getFileUploadErrorsForSource,
  FILE_UPLOAD_SOURCE,
} from 'common/utils/fileUploadUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {handleMulterError} from 'services/features/generalApplication/uploadEvidenceDocumentService';

const uploadEvidenceDocumentsForApplicationController = Router();
const viewPath = 'features/generalApplication/upload_documents';
const multerMiddleware = createMulterErrorMiddlewareForSingleField('selectedFile', 'uploadEvidenceDocumentsForApplicationController');

async function renderView(form: GenericForm<UploadGAFiles>, claim: Claim, claimId: string, res: Response, formattedSummary: SummarySection, index: number): Promise<void> {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const isConfirmPaidCCJAppType = isConfirmYouPaidCCJAppType(claim);
  const currentPage = isConfirmPaidCCJAppType ? GA_UPLOAD_DOCUMENTS_COSC_URL : GA_UPLOAD_DOCUMENTS_URL;
  const currentUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, currentPage), index);
  const backLinkUrl = BACK_URL;
  const headerTitle = isConfirmPaidCCJAppType ? 'COMMON.ASK_FOR_PROOF_OF_DEBT_PAYMENT' : getDynamicHeaderForMultipleApplications(claim);
  res.render(viewPath, {
    form,
    formattedSummary,
    cancelUrl,
    backLinkUrl,
    headerTitle,
    currentUrl,
  });
}

uploadEvidenceDocumentsForApplicationController.get([GA_UPLOAD_DOCUMENTS_URL, GA_UPLOAD_DOCUMENTS_COSC_URL], (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const index  = queryParamNumber(req, 'index');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKey(req);
    const uploadDocuments = new UploadGAFiles();
    let form = new GenericForm(uploadDocuments);
    const formattedSummary = summarySection(
      {
        title: '',
        summaryRows: [],
      });
    const fileUploadErrors = getFileUploadErrorsForSource(req, FILE_UPLOAD_SOURCE.GA_UPLOAD_EVIDENCE);
    if (fileUploadErrors?.length) {
      form = new GenericForm(uploadDocuments, fileUploadErrors);
    }
    if (req.query?.id) {
      await removeSelectedDocument(<AppRequest>req, redisKey, Number(req.query.id) - 1);
      const currentPage = isConfirmYouPaidCCJAppType(claim) ? GA_UPLOAD_DOCUMENTS_COSC_URL : GA_UPLOAD_DOCUMENTS_URL;
      const baseUrl = constructResponseUrlWithIdParams(claimId, currentPage);
      const redirectUrl = req.query?.lang ? `${baseUrl}?lang=${req.query.lang}` : baseUrl;
      return res.redirect(redirectUrl);
    }
    await getSummaryList(<AppRequest>req, formattedSummary, redisKey, claimId);
    await renderView(form, claim, claimId, res, formattedSummary, index);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

uploadEvidenceDocumentsForApplicationController.post([GA_UPLOAD_DOCUMENTS_URL, GA_UPLOAD_DOCUMENTS_COSC_URL], multerMiddleware, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const index  = queryParamNumber(req, 'index');
    const redisKey = generateRedisKey(req);
    const claim: Claim = await getStoredGeneralApplicationClaim(<AppRequest>req, redisKey);
    const isConfirmPaidCCJAppType = isConfirmYouPaidCCJAppType(claim);
    const currentPage = isConfirmPaidCCJAppType ? GA_UPLOAD_DOCUMENTS_COSC_URL : GA_UPLOAD_DOCUMENTS_URL;
    const currentUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, currentPage), index);
    const nextPageUrl = isConfirmPaidCCJAppType ? GA_CHECK_YOUR_ANSWERS_COSC_URL : GA_HEARING_ARRANGEMENTS_GUIDANCE_URL;

    const formattedSummary = summarySection(
      {
        title: '',
        summaryRows: [],
      });

    if (handleMulterError(req)) {
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }

    if (req.body.action === 'uploadButton') {
      await uploadSelectedFile(req, formattedSummary, claimId);
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    }
    const uploadDoc = new UploadGAFiles();
    const form = new GenericForm(uploadDoc);
    form.validateSync();
    if (form.hasFieldError('fileUpload') && (claim.generalApplication?.uploadEvidenceForApplication?.length ?? 0) === 0) {
      req.session.fileUpload = JSON.stringify(createUploadOneFileError());
      req.session.fileUploadSource = FILE_UPLOAD_SOURCE.GA_UPLOAD_EVIDENCE;
      return req.session.save(() => {
        res.redirect(`${currentUrl}`);
      });
    } else {
      res.redirect(constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, nextPageUrl), index));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default uploadEvidenceDocumentsForApplicationController;
