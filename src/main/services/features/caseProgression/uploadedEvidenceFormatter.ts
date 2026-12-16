import {
  EvidenceUploadDisclosure,
  EvidenceUploadExpert,
  EvidenceUploadTrial,
  EvidenceUploadWitness, OtherManageUpload, WithoutPrejudiceUpload,
} from 'models/document/documentType';
import {t} from 'i18next';
import {
  UploadDocumentTypes,
  UploadEvidenceDocumentType,
  UploadEvidenceExpert,
  UploadEvidenceWitness, UploadOtherDocumentType, UploadPart36RejectionDocumentType,
} from 'models/caseProgression/uploadDocumentsType';
import {formatEvidenceDocumentAlignedViewURL, formatDocumentViewURL} from 'common/utils/formatDocumentURL';
import {alignText} from 'form/models/alignText';
import {Document} from 'models/document/document';

type UploadedEvidenceCaseDocument = UploadEvidenceWitness | UploadEvidenceExpert | UploadEvidenceDocumentType | UploadOtherDocumentType | UploadPart36RejectionDocumentType;

export class UploadedEvidenceFormatter {

  static  getDocumentTypeName(documentType: EvidenceUploadDisclosure | EvidenceUploadWitness | EvidenceUploadExpert | EvidenceUploadTrial | OtherManageUpload | WithoutPrejudiceUpload, lang: string) {
    let documentName: string;

    switch(documentType)
    {
      case EvidenceUploadDisclosure.DOCUMENTS_FOR_DISCLOSURE:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.DOCUMENTS_FOR_DISCLOSURE', {lng: lang});
        break;
      case EvidenceUploadDisclosure.DISCLOSURE_LIST:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.DISCLOSURE_LIST', {lng: lang});
        break;
      case EvidenceUploadWitness.WITNESS_STATEMENT:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.WITNESS_STATEMENT', {lng: lang});
        break;
      case EvidenceUploadWitness.WITNESS_SUMMARY:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.WITNESS_SUMMARY', {lng: lang});
        break;
      case EvidenceUploadWitness.NOTICE_OF_INTENTION:
        documentName = t('PAGES.CLAIM_SUMMARY.NOTICE_OF_INTENTION', {lng: lang});
        break;
      case EvidenceUploadWitness.DOCUMENTS_REFERRED:
        documentName = t('PAGES.CLAIM_SUMMARY.DOCUMENTS_REFERRED_TO_STATEMENT', {lng: lang});
        break;
      case EvidenceUploadExpert.STATEMENT:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.JOINT_STATEMENT_OF_EXPERTS', {lng: lang});
        break;
      case EvidenceUploadExpert.EXPERT_REPORT:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.EXPERT_REPORT', {lng: lang});
        break;
      case EvidenceUploadExpert.QUESTIONS_FOR_EXPERTS:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.QUESTIONS_FOR_OTHER_PARTY', {lng: lang});
        break;
      case EvidenceUploadExpert.ANSWERS_FOR_EXPERTS:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.ANSWERS_TO_QUESTIONS', {lng: lang});
        break;
      case EvidenceUploadTrial.CASE_SUMMARY:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.CASE_SUMMARY', {lng: lang});
        break;
      case EvidenceUploadTrial.SKELETON_ARGUMENT:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.SKELETON_ARGUMENT', {lng: lang});
        break;
      case EvidenceUploadTrial.AUTHORITIES:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.LEGAL_AUTHORITIES', {lng: lang});
        break;
      case EvidenceUploadTrial.COSTS:
        documentName = t('PAGES.UPLOAD_EVIDENCE_DOCUMENTS.COSTS', {lng: lang});
        break;
      case EvidenceUploadTrial.DOCUMENTARY:
        documentName = t('PAGES.CLAIM_SUMMARY.DOCUMENTARY_EVIDENCE', {lng: lang});
        break;
      case OtherManageUpload.OTHER_MANAGE_DOCUMENT:
        documentName = t('PAGES.CLAIM_SUMMARY.DOCUMENTARY_EVIDENCE', {lng: lang});
        break;
      case WithoutPrejudiceUpload.WITHOUT_PREJUDICE_DOCUMENT:
        documentName = t('PAGES.CLAIM_SUMMARY.DOCUMENTARY_EVIDENCE', {lng: lang});
        break;
    }
    return documentName;
  }

  static getDocumentLink (document: UploadDocumentTypes, claimId: string) : string {
    const documentName = UploadedEvidenceFormatter.getDocumentFilename(document.caseDocument);
    const documentBinary = UploadedEvidenceFormatter.getDocumentBinaryUrl(document.caseDocument);

    return documentName && documentBinary ? formatDocumentViewURL(documentName, claimId, documentBinary) : '';
  }

  static getEvidenceDocumentLinkAlignedToRight(document: UploadDocumentTypes, claimId: string) : string {
    const documentName = UploadedEvidenceFormatter.getDocumentFilename(document.caseDocument);
    const documentBinary = UploadedEvidenceFormatter.getDocumentBinaryUrl(document.caseDocument);
    return formatEvidenceDocumentAlignedViewURL(documentName, claimId, documentBinary, alignText.ALIGN_TO_THE_RIGHT);
  }

  static getOtherDocumentLinkAlignedToRight(documentName: string, documentBinary: string, claimId: string) : string {
    return formatEvidenceDocumentAlignedViewURL(documentName, claimId, documentBinary, alignText.ALIGN_TO_THE_RIGHT);
  }

  static getDocumentFilename(caseDocument: UploadedEvidenceCaseDocument) {
    const document = UploadedEvidenceFormatter.getDocument(caseDocument);
    return document?.document_filename;
  }

  static getDocument(caseDocument: UploadEvidenceWitness | UploadEvidenceExpert | UploadEvidenceDocumentType | UploadOtherDocumentType | UploadPart36RejectionDocumentType): Document {
    if (caseDocument instanceof UploadEvidenceWitness) {
      return caseDocument.witnessOptionDocument;
    }
    if (caseDocument instanceof UploadEvidenceExpert) {
      return caseDocument.expertDocument;
    }
    if (caseDocument instanceof UploadEvidenceDocumentType) {
      return caseDocument.documentUpload;
    }
    if (caseDocument instanceof UploadOtherDocumentType) {
      return caseDocument.documentLink;
    }
    if (caseDocument instanceof UploadPart36RejectionDocumentType) {
      return caseDocument.document;
    }
    return undefined;
  }

  static getDocumentBinaryUrl(caseDocument: UploadEvidenceWitness | UploadEvidenceExpert | UploadEvidenceDocumentType | UploadOtherDocumentType | UploadPart36RejectionDocumentType) {
    const document = UploadedEvidenceFormatter.getDocument(caseDocument);
    return document?.document_binary_url? document?.document_binary_url : '';
  }

}
