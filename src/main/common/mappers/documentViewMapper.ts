import { MediationAgreement } from 'models/mediation/mediationAgreement';
import {
  DocumentInformation,
  DocumentLinkInformation,
  DocumentsViewComponent,
} from 'form/models/documents/DocumentsViewComponent';
import { CASE_DOCUMENT_VIEW_URL } from 'routes/features/document/urls';
import { documentIdExtractor } from 'common/utils/stringUtils';
import { formatDateToFullDate } from 'common/utils/dateUtils';
import { Claim } from 'models/claim';
import {
  buildSystemGeneratedCaseDocumentUrl,
  getSystemGeneratedCaseDocumentIdByType,
} from 'models/document/systemGeneratedCaseDocuments';
import { DocumentType } from 'models/document/documentType';
import { MediationUploadDocumentsCCD } from 'models/mediation/uploadDocuments/uploadDocumentsCCD';
import {
  isMediationDocumentsReferred,
  isMediationNonAttendanceDocs,
} from 'services/features/document/mediation/mediationDocumentService';
import { isUsablePathSegment } from 'common/utils/routeParamUtils';

export const mapperMediationAgreementToDocumentView = (documentTitle: string, mediationAgreement: MediationAgreement, mediationSettlementAgreedAt: Date, claimId: string, lang: string) => {

  return new DocumentsViewComponent(documentTitle, Array.of(
    new DocumentInformation(
      mediationAgreement.name,
      formatDateToFullDate(mediationSettlementAgreedAt, lang),
      new DocumentLinkInformation(
        CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId',
          documentIdExtractor(mediationAgreement.document.document_binary_url)),
        mediationAgreement.document.document_filename))));
};

export const mapperDefendantResponseToDocumentView = (documentTitle: string, fileName: string, claim: Claim, claimId: string, lang: string) => {
  const caseId = claim.legacyCaseReference;
  const documentId = getDocumentId(claim, 'Stitched');
  const documentUrl = buildSystemGeneratedCaseDocumentUrl(claimId, documentId, CASE_DOCUMENT_VIEW_URL);
  return new DocumentsViewComponent(documentTitle, Array.of(
    new DocumentInformation(
      fileName,
      formatDateToFullDate(claim.respondent1ResponseDate, lang),
      documentUrl ? new DocumentLinkInformation(documentUrl, `defendant-response-${caseId}.pdf`) : undefined)));
};

export const mapperMediationDocumentsToDocumentView = (documentTitle: string, mediationDocuments: MediationUploadDocumentsCCD[] , claimId: string, lang: string) => {
  if (mediationDocuments.length > 0){
    return new DocumentsViewComponent(documentTitle,
      mediationDocuments.map((item) => {
        let fileName: string;
        if (isMediationNonAttendanceDocs(item.value)){
          fileName = item.value.yourName;
        } else  if (isMediationDocumentsReferred(item.value)){
          fileName = item.value.documentType;
        }
        return new DocumentInformation(
          fileName,
          formatDateToFullDate(item.value.documentUploadedDatetime, lang),
          new DocumentLinkInformation(
            CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId',
              documentIdExtractor(item.value.document.document_binary_url)),
            item.value.document.document_filename));
      }),
    );
  }
};

export function getDocumentId(claim: Claim, stitchedDoc?: string): string | undefined {
  const systemGeneratedCaseDocuments = claim.systemGeneratedCaseDocuments;
  if (!systemGeneratedCaseDocuments?.length) {
    return undefined;
  }

  // Prefer stitched DEFENDANT_DEFENCE, then any usable DEFENDANT_DEFENCE, then defendant SEALED_CLAIM.
  const candidates: Array<() => string | undefined> = [
    () => {
      for (const doc of systemGeneratedCaseDocuments) {
        if (doc.value.documentType == DocumentType.DEFENDANT_DEFENCE
          && doc.value.documentName.startsWith(stitchedDoc)) {
          const extractedId = documentIdExtractor(doc.value?.documentLink?.document_binary_url);
          if (isUsablePathSegment(extractedId)) {
            return extractedId;
          }
        }
      }
      return undefined;
    },
    () => getSystemGeneratedCaseDocumentIdByType(systemGeneratedCaseDocuments, DocumentType.DEFENDANT_DEFENCE),
    () => getSystemGeneratedCaseDocumentIdByType(systemGeneratedCaseDocuments, DocumentType.SEALED_CLAIM, 'defendant'),
  ];

  for (const getCandidate of candidates) {
    const documentId = getCandidate();
    if (isUsablePathSegment(documentId)) {
      return documentId;
    }
  }
  return undefined;
}
