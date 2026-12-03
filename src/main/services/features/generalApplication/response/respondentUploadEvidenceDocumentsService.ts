import {SummarySection} from 'models/summaryList/summarySections';
import { generateRedisKeyForGA } from 'modules/draft-store/draftStoreService';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {summaryRow} from 'models/summaryList/summaryList';
import { constructResponseUrlWithIdAndAppIdParams } from 'common/utils/urlFormatter';
import { GA_RESPONDENT_UPLOAD_DOCUMENT_URL } from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {uploadEachSelectedFile} from 'services/features/generalApplication/documentUpload/uploadEachSelectedFile';
import {saveUploadErrorsToSession} from 'services/features/generalApplication/uploadEvidenceDocumentService';
import {FILE_UPLOAD_SOURCE} from 'common/utils/fileUploadUtils';
import { getDraftGARespondentResponse, saveDraftGARespondentResponse } from './generalApplicationResponseStoreService';
import {DeleteFileTarget, deleteRemovedGADocuments, isDeleteFileTargetFor, withDocumentId} from 'services/features/generalApplication/documentUpload/deleteUploadedGADocuments';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('claimantResponseService');

export const getSummaryList = async (req: AppRequest, formattedSummary: SummarySection, redisKey: string, claimId: string, appId: string): Promise<void> => {
  const gaResponse = await getDraftGARespondentResponse(req, redisKey);
  let index = 0;
  gaResponse?.uploadEvidenceDocuments?.forEach((uploadDocument: UploadGAFiles) => {
    index= index+ 1;
    return formattedSummary.summaryList.rows.push(withDocumentId(summaryRow(uploadDocument.caseDocument.documentName, '', constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONDENT_UPLOAD_DOCUMENT_URL + '?id=' + index), 'Remove document'), uploadDocument));
  });
  return undefined;
};

export const saveDocumentsToUploaded = async (req: AppRequest, redisKey: string, uploadDocument: UploadGAFiles): Promise<void> => {
  try {
    const gaResponse = await getDraftGARespondentResponse(req, redisKey);
    await saveDraftGARespondentResponse(req, redisKey, gaResponse);
    gaResponse.uploadEvidenceDocuments.push(uploadDocument);
    await saveDraftGARespondentResponse(req, redisKey, gaResponse);
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export const removeDocumentFromRedis = async (req: AppRequest, redisKey: string, target: DeleteFileTarget) : Promise<void> => {
  try {
    const gaResponse = await getDraftGARespondentResponse(req, redisKey);
    if (!isDeleteFileTargetFor(gaResponse?.uploadEvidenceDocuments?.[target.index], target)) {
      return;
    }
    const removedDocuments = gaResponse.uploadEvidenceDocuments.splice(target.index, 1);
    await saveDraftGARespondentResponse(req, redisKey, gaResponse);
    await deleteRemovedGADocuments(req, removedDocuments, gaResponse?.uploadEvidenceDocuments, 'respondentUploadEvidenceDocumentsService');
  } catch(error) {
    logger.error(error);
    throw error;
  }
};

export const uploadSelectedFile = async (req: AppRequest, summarySection: SummarySection, claimId: string, appId: string): Promise<void> => {
  try {
    const redisKey = generateRedisKeyForGA(req);
    const errors = await uploadEachSelectedFile(req, () => new UploadGAFiles(), (uploadDocument) => saveDocumentsToUploaded(req, redisKey, uploadDocument));
    await getSummaryList(req, summarySection, redisKey, claimId, appId);
    saveUploadErrorsToSession(req, errors, FILE_UPLOAD_SOURCE.GA_RESPONDENT_UPLOAD);
  } catch(error) {
    logger.error(error);
    throw error;
  }
};
