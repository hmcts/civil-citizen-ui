import { AppRequest } from 'common/models/AppRequest';
import { Claim } from 'common/models/claim';
import { UploadAdditionalDocument } from 'common/models/generalApplication/UploadAdditionalDocument';
import { SummaryRow, summaryRow, summaryRowWithTextValue } from 'common/models/summaryList/summaryList';
import { SummarySection, summarySection } from 'common/models/summaryList/summarySections';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {
  getClaimForGeneralApplication,
  saveGeneralApplicationClaim,
} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { uploadEachSelectedFile } from './documentUpload/uploadEachSelectedFile';
import { DeleteFileTarget, deleteRemovedGADocuments, isDeleteFileTargetFor, withDocumentId } from './documentUpload/deleteUploadedGADocuments';
import { saveUploadErrorsToSession } from './uploadEvidenceDocumentService';
import { createUploadOneFileError, FILE_UPLOAD_SOURCE } from 'common/utils/fileUploadUtils';
import { t } from 'i18next';
import { GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL } from 'routes/urls';
import { toGeneralApplication } from 'common/models/generalApplication/GeneralApplication';
import { PaymentSuccessfulSectionBuilder } from '../claim/paymentSuccessfulSectionBuilder';
import { getLng } from 'common/utils/languageToggleUtils';
import { constructResponseUrlWithIdAndAppIdParams } from 'common/utils/urlFormatter';
import {ApplicationResponse} from 'models/generalApplication/applicationResponse';
import {ApplicationState} from 'models/generalApplication/applicationSummary';

const { v4: uuIdv4 } = require('uuid');
const { Logger } = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('additionalDocumentService');

export const getSummaryList = (additionalDocumentsList: UploadAdditionalDocument[], claimId: string, gaId: string, lng: any): SummarySection => {
  let index = 0;
  const toc = t('PAGES.UPLOAD_DOCUMENTS.TYPE_OF_DOCUMENT', {lng});
  const formattedSummary = summarySection(
    {
      title: '',
      summaryRows: [],
    });
  additionalDocumentsList.forEach((uploadDocument: UploadAdditionalDocument) => {
    index = index + 1;
    formattedSummary.summaryList.rows.push(summaryRowWithTextValue(toc, uploadDocument.typeOfDocument));
    formattedSummary.summaryList.rows.push(withDocumentId(summaryRowWithTextValue(uploadDocument.caseDocument.documentName, '', `${constructResponseUrlWithIdAndAppIdParams(claimId, gaId, GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL)}?indexId=${index}`, 'Remove document'), uploadDocument));
  });
  return formattedSummary;
};

export const removeSelectedDocument = async (req: AppRequest, redisKey: string, claim: Claim, target: DeleteFileTarget, userId?: string): Promise<void> => {
  try {
    const uploadedDocuments = claim?.generalApplication?.uploadAdditionalDocuments;
    if (!isDeleteFileTargetFor(uploadedDocuments?.[target.index], target)) {
      return;
    }
    const removedDocuments = uploadedDocuments.splice(target.index, 1);
    await saveGeneralApplicationClaim(req, redisKey, claim, false, userId);
    await deleteRemovedGADocuments(req, removedDocuments, uploadedDocuments, 'additionalDocumentService');
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export const uploadSelectedFile = async (req: AppRequest, claim: Claim) => {
  const createDocument = () => {
    const uploadedDocument = new UploadAdditionalDocument();
    uploadedDocument.typeOfDocument = req.body.typeOfDocument?.trim();
    return uploadedDocument;
  };
  const saveDocument = async (uploadedDocument: UploadAdditionalDocument) => {
    claim.generalApplication.uploadAdditionalDocuments.push(uploadedDocument);
    await saveGeneralApplicationClaim(req, generateRedisKey(req), claim, false, req.session.user?.id);
  };
  const errors = await uploadEachSelectedFile(req, createDocument, saveDocument);
  saveUploadErrorsToSession(req, errors, FILE_UPLOAD_SOURCE.GA_ADDITIONAL_DOCUMENTS);
};

export const getContinueWithoutDocumentsErrors = (typeOfDocument?: string) => {
  const typeOfDocumentErrors = typeOfDocument?.trim() ? [] : [{
    property: 'typeOfDocument',
    value: typeOfDocument ?? '',
    constraints: {isNotEmpty: 'ERRORS.GENERAL_APPLICATION.TYPE_OF_DOC'},
  }];
  return [...typeOfDocumentErrors, ...createUploadOneFileError()];
};

export const getClaimDetailsById = async (req: AppRequest): Promise<Claim> => {
  try {
    const claim = await getClaimForGeneralApplication(req.params.id, req, true);
    const gaApplication = toGeneralApplication(claim.generalApplication);
    claim.generalApplication = gaApplication;
    return claim;
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export const prepareCCDData = (uploadAdditionalDocuments: UploadAdditionalDocument[]) => {
  return uploadAdditionalDocuments.map(doc => {
    return {
      id: uuIdv4(),
      value: {
        typeOfDocument: doc.typeOfDocument,
        documentUpload: {
          document_url: doc.caseDocument.documentLink.document_url,
          document_binary_url: doc.caseDocument.documentLink.document_binary_url,
          document_filename: doc.caseDocument.documentName,
        },
      },
    };
  });
};

export const buildSummarySectionForAdditionalDoc = (additionalDocumentsList: UploadAdditionalDocument[], claimId: string, gaId: string, lng: any) => {
  const rows: SummaryRow[] = [];
  const toc = t('PAGES.UPLOAD_DOCUMENTS.TYPE_OF_DOCUMENT', {lng});
  const uf = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.CHECK_YOUR_ANSWERS_DOCUMENT_UPLOADED_2', {lng});
  const changeLabel = (): string => t('COMMON.BUTTONS.CHANGE', {lng});
  additionalDocumentsList.forEach(doc => {
    rows.push(summaryRow(toc, doc.typeOfDocument));
    rows.push(summaryRow(uf, doc.caseDocument.documentName, GA_UPLOAD_ADDITIONAL_DOCUMENTS_URL.replace(':id', claimId).replace(':appId', gaId), changeLabel()));
  });
  return rows;
};

export const getContentForPanel = (lng: string) => {
  const panelBuilder = new PaymentSuccessfulSectionBuilder();
  panelBuilder.addPanelForConfirmation('PAGES.GENERAL_APPLICATION.ADDITIONAL_DOCUMENTS.UPLOADED_ADDITIONAL_DOCS', getLng(lng));
  return panelBuilder.build();
};

export const getContentForBody = (lng: string) => {
  const contentBuilder = new PaymentSuccessfulSectionBuilder();
  return contentBuilder.addTitle('PAGES.GENERAL_APPLICATION.GA_PAYMENT_SUCCESSFUL.WHAT_HAPPENS_NEXT', { lng: getLng(lng) })
    .addParagraph('PAGES.GENERAL_APPLICATION.ADDITIONAL_DOCUMENTS.JUDGE_WILL_REVIEW', { lng: getLng(lng) })
    .build();
};

export const getContentForCloseButton = (redirectUrl: string) => {
  return new PaymentSuccessfulSectionBuilder()
    .addButton('COMMON.BUTTONS.CLOSE_AND_RETURN_TO_DASHBOARD', redirectUrl)
    .build();
};

export const canUploadAddlDoc = (applicationResponse: ApplicationResponse): boolean => {
  const availableStates: ApplicationState[] = [ApplicationState.APPLICATION_SUBMITTED_AWAITING_JUDICIAL_DECISION,
    ApplicationState.AWAITING_RESPONDENT_RESPONSE,
    ApplicationState.AWAITING_DIRECTIONS_ORDER_DOCS,
    ApplicationState.AWAITING_WRITTEN_REPRESENTATIONS,
    ApplicationState.AWAITING_ADDITIONAL_INFORMATION,
    ApplicationState.APPLICATION_ADD_PAYMENT,
    ApplicationState.LISTING_FOR_A_HEARING,
    ApplicationState.HEARING_SCHEDULED,
  ];
  if(availableStates.includes(applicationResponse.state)) {
    return true;
  }
  return false;
};
