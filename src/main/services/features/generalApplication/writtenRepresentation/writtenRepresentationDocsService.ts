import { UploadGAFiles } from 'common/models/generalApplication/uploadGAFiles';
import { SummaryRow, summaryRow, summaryRowHtml } from 'common/models/summaryList/summaryList';
import { SummarySection } from 'common/models/summaryList/summarySections';
import { t } from 'i18next';
import { getGADocumentsFromDraftStore } from 'modules/draft-store/draftGADocumentService';
import {GA_PROVIDE_MORE_INFORMATION_URL, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL} from 'routes/urls';
import {constructResponseUrlWithIdAndAppIdParams} from 'common/utils/urlFormatter';
import {escapeHtml} from 'common/utils/escapeHtml';
import {AppRequest} from 'models/AppRequest';
import {withDocumentId} from 'services/features/generalApplication/documentUpload/deleteUploadedGADocuments';

export const getSummaryList = async (req: AppRequest, formattedSummary: SummarySection, redisKey: string, url: string): Promise<void> => {
  const uploadedDocuments = await getGADocumentsFromDraftStore(req, redisKey);
  let index = 0;
  uploadedDocuments.forEach((uploadDocument: UploadGAFiles) => {
    index = index + 1;
    formattedSummary.summaryList.rows.push(withDocumentId(summaryRow(uploadDocument.caseDocument.documentName, '', `${url}?id=${index}`, 'Remove document'), uploadDocument));
  });
};

export const buildSummarySection = (writtenRepText: string, uploadDocumentsList: UploadGAFiles[], claimId: string, appId: string, lng: any) => {
  const rows: SummaryRow[] = [];
  const changeLabel = (): string => t('COMMON.BUTTONS.CHANGE', { lng });
  if (writtenRepText.length > 0) {
    const rowValue = `${writtenRepText}`;
    rows.push(summaryRow(t('PAGES.GENERAL_APPLICATION.RESPONDENT_UPLOAD_OPTION.TITLE', {lng}), rowValue, constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_PROVIDE_MORE_INFORMATION_URL), changeLabel()));
  }
  if (uploadDocumentsList.length > 0) {
    let rowValueDoc: string;
    rowValueDoc = '<ul class="no-list-style">';
    uploadDocumentsList.forEach(doc => {
      rowValueDoc += `<li>${escapeHtml(doc.caseDocument.documentName)}</li>`;
    });
    rowValueDoc += '</ul>';
    rows.push(summaryRowHtml(t('PAGES.GENERAL_APPLICATION.UPLOAD_MORE_INFO_DOCUMENTS.UPLOAD_DOC_CYA_TITLE', {lng}), rowValueDoc, constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_UPLOAD_WRITTEN_REPRESENTATION_DOCS_URL), changeLabel()));
  }
  return rows;
};
