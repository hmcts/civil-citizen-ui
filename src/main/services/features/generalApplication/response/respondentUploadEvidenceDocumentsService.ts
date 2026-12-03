import {SummarySection} from 'models/summaryList/summarySections';
import { generateRedisKeyForGA } from 'modules/draft-store/draftStoreService';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {summaryRow} from 'models/summaryList/summaryList';
import { constructResponseUrlWithIdAndAppIdParams } from 'common/utils/urlFormatter';
import { GA_RESPONDENT_UPLOAD_DOCUMENT_URL } from 'routes/urls';
import {GenericForm} from 'form/models/genericForm';
import {AppRequest} from 'models/AppRequest';
import {TypeOfDocumentSectionMapper} from 'services/features/caseProgression/TypeOfDocumentSectionMapper';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import { t } from 'i18next';
import {translateErrors} from 'services/features/generalApplication/uploadEvidenceDocumentService';
import {FILE_UPLOAD_SOURCE} from 'common/utils/fileUploadUtils';
import { getDraftGARespondentResponse, saveDraftGARespondentResponse } from './generalApplicationResponseStoreService';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('claimantResponseService');
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClientForDocRetrieve: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl, true);

export const getSummaryList = async (req: AppRequest, formattedSummary: SummarySection, redisKey: string, claimId: string, appId: string): Promise<void> => {
  const gaResponse = await getDraftGARespondentResponse(req, redisKey);
  let index = 0;
  gaResponse?.uploadEvidenceDocuments?.forEach((uploadDocument: UploadGAFiles) => {
    index= index+ 1;
    return formattedSummary.summaryList.rows.push(summaryRow(uploadDocument.caseDocument.documentName, '', constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONDENT_UPLOAD_DOCUMENT_URL + '?id=' + index), 'Remove document'));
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

export const removeDocumentFromRedis = async (req: AppRequest, redisKey: string, index: number) : Promise<void> => {
  try {
    const gaResponse = await getDraftGARespondentResponse(req, redisKey);
    gaResponse?.uploadEvidenceDocuments?.splice(index, 1);
    await saveDraftGARespondentResponse(req, redisKey, gaResponse);
  } catch(error) {
    logger.error(error);
    throw error;
  }
};

export const uploadSelectedFile = async (req: AppRequest, summarySection: SummarySection, claimId: string, appId: string): Promise<void> => {
  try {
    const uploadDocument = new UploadGAFiles();
    const redisKey = generateRedisKeyForGA(req);
    const fileUpload = TypeOfDocumentSectionMapper.mapToSingleFile(req);
    uploadDocument.fileUpload = fileUpload;
    const form = new GenericForm(uploadDocument);
    form.validateSync();
    delete uploadDocument.fileUpload; // release file memory
    if (!form.hasErrors()) {
      uploadDocument.caseDocument = await civilServiceClientForDocRetrieve.uploadDocument(<AppRequest>req, fileUpload);
      await saveDocumentsToUploaded(req, redisKey, uploadDocument);
      await getSummaryList(req, summarySection, redisKey, claimId, appId);
    } else {
      const errors = translateErrors(form.getAllErrors(), t);
      req.session.fileUpload = JSON.stringify(errors);
      req.session.fileUploadSource = FILE_UPLOAD_SOURCE.GA_RESPONDENT_UPLOAD;
    }
  } catch(error) {
    logger.error(error);
    throw error;
  }
};
