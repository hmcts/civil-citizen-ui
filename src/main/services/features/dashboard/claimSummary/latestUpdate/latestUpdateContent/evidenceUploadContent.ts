import {LatestUpdateSectionBuilder} from 'models/LatestUpdateSectionBuilder/latestUpdateSectionBuilder';
import {Claim} from 'models/claim';
import {CASE_DOCUMENT_DOWNLOAD_URL} from 'routes/features/document/urls';
import {UPLOAD_YOUR_DOCUMENTS_URL} from 'routes/features/caseProgression/urls';
import {DocumentType} from 'models/document/documentType';
import {ClaimSummarySection} from 'form/models/claimSummarySection';
import {
  buildSystemGeneratedCaseDocumentUrl,
  getSystemGeneratedCaseDocumentIdByType,
} from 'models/document/systemGeneratedCaseDocuments';

export const getEvidenceUpload = (claim: Claim) : ClaimSummarySection[] => {
  if (claim?.caseProgressionHearing?.hearingDate){
    return getEvidenceUploadSectionWithBundleDeadline(claim.id, claim.bundleStitchingDeadline, claim);
  } else {
    return getEvidenceUploadSectionWithoutBundleDeadline(claim.id, claim);
  }
};

const getEvidenceUploadSectionWithBundleDeadline = (claimId: string, deadline: string, claim: Claim) : ClaimSummarySection[] => {
  const directionsOrderUrl = buildSystemGeneratedCaseDocumentUrl(
    claimId,
    getSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, DocumentType.SDO_ORDER),
    CASE_DOCUMENT_DOWNLOAD_URL,
  );
  return new LatestUpdateSectionBuilder()
    .addTitle('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.TITLE')
    .addWarning('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.DOCUMENTS_DUE_BY', {bundleStitchingDeadline: deadline})
    .addParagraph('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.YOU_CAN_UPLOAD_AND_SUBMIT_DOCUMENTS')
    .addDocumentLinkOrUnavailable('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.SDO', directionsOrderUrl, 'PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.FOLLOW_INSTRUCTIONS_IN', 'PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.FOUND_UNDER_NOTICES_AND_ORDERS')
    .addParagraph('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.DOCUMENTS_SUBMITTED_NOT_CONSIDERED')
    .addButton('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.TITLE', UPLOAD_YOUR_DOCUMENTS_URL.replace(':id', claimId))
    .build();
};

const getEvidenceUploadSectionWithoutBundleDeadline = (claimId: string, claim: Claim) : ClaimSummarySection[] => {
  const directionsOrderUrl = buildSystemGeneratedCaseDocumentUrl(
    claimId,
    getSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, DocumentType.SDO_ORDER),
    CASE_DOCUMENT_DOWNLOAD_URL,
  );
  return new LatestUpdateSectionBuilder()
    .addTitle('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.TITLE')
    .addParagraph('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.YOU_CAN_UPLOAD_AND_SUBMIT_DOCUMENTS')
    .addDocumentLinkOrUnavailable('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.SDO', directionsOrderUrl, 'PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.FOLLOW_INSTRUCTIONS_IN', 'PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.FOUND_UNDER_NOTICES_AND_ORDERS')
    .addParagraph('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.DOCUMENTS_SUBMITTED_NOT_CONSIDERED')
    .addButton('PAGES.LATEST_UPDATE_CONTENT.EVIDENCE_UPLOAD.TITLE', UPLOAD_YOUR_DOCUMENTS_URL.replace(':id', claimId))
    .build();
};
