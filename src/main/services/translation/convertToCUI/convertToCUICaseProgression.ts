import {CCDClaim} from 'models/civilClaimResponse';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {
  UploadDocuments,
  UploadDocumentTypes, UploadEvidenceDocumentType,
  UploadEvidenceElementCCD, UploadEvidenceExpert, UploadEvidenceWitness, UploadOtherDocumentType,
  UploadPart36RejectionDocumentType,
} from 'models/caseProgression/uploadDocumentsType';
import {
  EvidenceUploadDisclosure,
  EvidenceUploadExpert,
  EvidenceUploadTrial,
  EvidenceUploadWitness,
  OtherManageUpload, WithoutPrejudiceUpload,
} from 'models/document/documentType';
import {TypesOfEvidenceUploadDocuments} from 'models/caseProgression/TypesOfEvidenceUploadDocument';
import {Bundle} from 'models/caseProgression/bundles/bundle';
import {
  FinalOrderDocumentCollection,
} from 'models/caseProgression/finalOrderDocumentCollectionType';
import {toCUITrialArrangements} from 'services/translation/convertToCUI/convertToCUITrialArrangements';
import {ApplyHelpFeesReferenceForm} from 'form/models/caseProgression/hearingFee/applyHelpFeesReferenceForm';
import {YesNo} from 'form/models/yesNo';

export const toCUICaseProgression = (ccdClaim: CCDClaim): CaseProgression => {
  if (!ccdClaim) {
    return undefined;
  } else {
    const caseProgression : CaseProgression = new CaseProgression();

    const applicantUploadDocuments = applicantDocuments(ccdClaim);
    const defendantUploadDocuments = defendantDocuments(ccdClaim);
    const managedDocumentsUploadedByCaseWorker : UploadDocumentTypes[] = claimDocuments(ccdClaim);
    const managedDocuments = managedDocumentsUploadedByCaseWorker.filter(document => document !== undefined && (document.caseDocument as UploadOtherDocumentType)?.documentType !== 'WITHOUT_PREJUDICE_PART_36_OFFER_OR_REJECTIONS');
    const withoutPrejudiceManageDocuments = managedDocumentsUploadedByCaseWorker.filter(document => document !== undefined && (document.caseDocument as UploadOtherDocumentType)?.documentType === 'WITHOUT_PREJUDICE_PART_36_OFFER_OR_REJECTIONS');
    const part36UploadDocuments = mapToPart36UploadDocumentTypes(withoutPrejudiceManageDocuments);
    const withoutPrejudiceDocumentsUploadedByUsers = withoutPreDocuments(ccdClaim);
    const withoutPrejudiceDocuments = [ ...(withoutPrejudiceDocumentsUploadedByUsers ?? []), ...(part36UploadDocuments ?? [])];
    caseProgression.claimantUploadDocuments =
      new UploadDocuments(applicantUploadDocuments.disclosure, applicantUploadDocuments.witness, applicantUploadDocuments.expert, applicantUploadDocuments.trial, managedDocuments, withoutPrejudiceDocuments);
    caseProgression.defendantUploadDocuments =
      new UploadDocuments(defendantUploadDocuments.disclosure, defendantUploadDocuments.witness, defendantUploadDocuments.expert, defendantUploadDocuments.trial, managedDocuments, withoutPrejudiceDocuments);
    caseProgression.claimantLastUploadDate = ccdClaim.caseDocumentUploadDate ? new Date(ccdClaim.caseDocumentUploadDate) : undefined;
    caseProgression.defendantLastUploadDate = ccdClaim.caseDocumentUploadDateRes ? new Date(ccdClaim.caseDocumentUploadDateRes): undefined;

    caseProgression.caseBundles = [] as Bundle[];
    if(ccdClaim?.caseBundles) {
      ccdClaim?.caseBundles.forEach(element => {caseProgression.caseBundles.push(new Bundle(element.value?.title, element.value?.stitchedDocument, element.value?.createdOn, element.value?.bundleHearingDate));});
    }

    const claimantTrialArrangements =  toCUITrialArrangements(ccdClaim, true) ;
    if (claimantTrialArrangements) {
      caseProgression.claimantTrialArrangements = claimantTrialArrangements;
    }
    const defendantTrialArrangements = toCUITrialArrangements(ccdClaim, false);
    if (defendantTrialArrangements) {
      caseProgression.defendantTrialArrangements = defendantTrialArrangements;
    }

    caseProgression.finalOrderDocumentCollection = finalOrderDocuments(ccdClaim);
    caseProgression.courtOfficersOrders = courtOfficerOrders(ccdClaim);

    if(ccdClaim.hearingHelpFeesReferenceNumber) {
      caseProgression.helpFeeReferenceNumberForm = new ApplyHelpFeesReferenceForm(YesNo.YES, ccdClaim.hearingHelpFeesReferenceNumber);
    }

    caseProgression.requestForReconsiderationDeadline = ccdClaim.requestForReconsiderationDeadline;
    caseProgression.requestForReconsiderationDocument = ccdClaim.requestForReconsiderationDocument;
    caseProgression.requestForReconsiderationDocumentRes = ccdClaim.requestForReconsiderationDocumentRes;
    caseProgression.courtOfficerOrder = ccdClaim.previewCourtOfficerOrder;
    return caseProgression;
  }
};

const mapToPart36UploadDocumentTypes = (withoutPrejudiceManageDocuments: UploadDocumentTypes[]) => {
  const uploadDocuments = [] as UploadDocumentTypes[];
  withoutPrejudiceManageDocuments.forEach((document) => {
    const otherManageDocument = document.caseDocument as UploadOtherDocumentType;
    const part36Document = new UploadPart36RejectionDocumentType(otherManageDocument.documentName, otherManageDocument.documentLink, otherManageDocument.createdDatetime);
    uploadDocuments.push(new UploadDocumentTypes(false, part36Document, WithoutPrejudiceUpload.WITHOUT_PREJUDICE_DOCUMENT));
  });
  return uploadDocuments;
};

//Claimant
const applicantDocuments =  (ccdClaim: CCDClaim): UploadDocuments => {
  const caseProgression = new CaseProgression;
  caseProgression.claimantUploadDocuments = new UploadDocuments();
  caseProgression.claimantUploadDocuments.disclosure = [] as UploadDocumentTypes[];
  const uploadApplicantDisclosureDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentDisclosureList, uploadApplicantDisclosureDocuments, EvidenceUploadDisclosure.DISCLOSURE_LIST);
  convertToUploadDocumentTypes(ccdClaim.documentForDisclosure, uploadApplicantDisclosureDocuments, EvidenceUploadDisclosure.DOCUMENTS_FOR_DISCLOSURE);

  caseProgression.claimantUploadDocuments.disclosure = uploadApplicantDisclosureDocuments;

  caseProgression.claimantUploadDocuments.witness = [] as UploadDocumentTypes[];
  const uploadApplicantWitnessDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentWitnessStatement, uploadApplicantWitnessDocuments, EvidenceUploadWitness.WITNESS_STATEMENT);
  convertToUploadDocumentTypes(ccdClaim.documentWitnessSummary, uploadApplicantWitnessDocuments, EvidenceUploadWitness.WITNESS_SUMMARY);
  convertToUploadDocumentTypes(ccdClaim.documentHearsayNotice, uploadApplicantWitnessDocuments, EvidenceUploadWitness.NOTICE_OF_INTENTION);
  convertToUploadDocumentTypes(ccdClaim.documentReferredInStatement, uploadApplicantWitnessDocuments, EvidenceUploadWitness.DOCUMENTS_REFERRED);

  caseProgression.claimantUploadDocuments.witness = uploadApplicantWitnessDocuments;

  caseProgression.claimantUploadDocuments.expert = [] as UploadDocumentTypes[];
  const uploadApplicantExpertDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentExpertReport, uploadApplicantExpertDocuments, EvidenceUploadExpert.EXPERT_REPORT);
  convertToUploadDocumentTypes(ccdClaim.documentJointStatement, uploadApplicantExpertDocuments, EvidenceUploadExpert.STATEMENT);
  convertToUploadDocumentTypes(ccdClaim.documentQuestions, uploadApplicantExpertDocuments, EvidenceUploadExpert.QUESTIONS_FOR_EXPERTS);
  convertToUploadDocumentTypes(ccdClaim.documentAnswers, uploadApplicantExpertDocuments, EvidenceUploadExpert.ANSWERS_FOR_EXPERTS);

  caseProgression.claimantUploadDocuments.expert = uploadApplicantExpertDocuments;

  caseProgression.claimantUploadDocuments.trial = [] as UploadDocumentTypes[];
  const uploadApplicantTrialDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentCaseSummary, uploadApplicantTrialDocuments, EvidenceUploadTrial.CASE_SUMMARY);
  convertToUploadDocumentTypes(ccdClaim.documentSkeletonArgument, uploadApplicantTrialDocuments, EvidenceUploadTrial.SKELETON_ARGUMENT);
  convertToUploadDocumentTypes(ccdClaim.documentAuthorities, uploadApplicantTrialDocuments, EvidenceUploadTrial.AUTHORITIES);
  convertToUploadDocumentTypes(ccdClaim.documentCosts, uploadApplicantTrialDocuments, EvidenceUploadTrial.COSTS);
  convertToUploadDocumentTypes(ccdClaim.documentEvidenceForTrial, uploadApplicantTrialDocuments, EvidenceUploadTrial.DOCUMENTARY);

  caseProgression.claimantUploadDocuments.trial = uploadApplicantTrialDocuments;
  return caseProgression.claimantUploadDocuments;
};

// Defendant
const defendantDocuments =  (ccdClaim: CCDClaim): UploadDocuments => {
  const caseProgression = new CaseProgression;
  caseProgression.defendantUploadDocuments = new UploadDocuments();
  caseProgression.defendantUploadDocuments.disclosure = [] as UploadDocumentTypes[];
  const uploadDefendantDisclosureDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentDisclosureListRes, uploadDefendantDisclosureDocuments, EvidenceUploadDisclosure.DISCLOSURE_LIST);
  convertToUploadDocumentTypes(ccdClaim.documentForDisclosureRes, uploadDefendantDisclosureDocuments, EvidenceUploadDisclosure.DOCUMENTS_FOR_DISCLOSURE);

  caseProgression.defendantUploadDocuments.disclosure = uploadDefendantDisclosureDocuments;

  caseProgression.defendantUploadDocuments.witness = [] as UploadDocumentTypes[];
  const uploadDefendantWitnessDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentWitnessStatementRes, uploadDefendantWitnessDocuments, EvidenceUploadWitness.WITNESS_STATEMENT);
  convertToUploadDocumentTypes(ccdClaim.documentWitnessSummaryRes, uploadDefendantWitnessDocuments, EvidenceUploadWitness.WITNESS_SUMMARY);
  convertToUploadDocumentTypes(ccdClaim.documentHearsayNoticeRes, uploadDefendantWitnessDocuments, EvidenceUploadWitness.NOTICE_OF_INTENTION);
  convertToUploadDocumentTypes(ccdClaim.documentReferredInStatementRes, uploadDefendantWitnessDocuments, EvidenceUploadWitness.DOCUMENTS_REFERRED);

  caseProgression.defendantUploadDocuments.witness = uploadDefendantWitnessDocuments;

  caseProgression.defendantUploadDocuments.expert = [] as UploadDocumentTypes[];
  const uploadDefendantExpertDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentExpertReportRes, uploadDefendantExpertDocuments, EvidenceUploadExpert.EXPERT_REPORT);
  convertToUploadDocumentTypes(ccdClaim.documentJointStatementRes, uploadDefendantExpertDocuments, EvidenceUploadExpert.STATEMENT);
  convertToUploadDocumentTypes(ccdClaim.documentQuestionsRes, uploadDefendantExpertDocuments, EvidenceUploadExpert.QUESTIONS_FOR_EXPERTS);
  convertToUploadDocumentTypes(ccdClaim.documentAnswersRes, uploadDefendantExpertDocuments, EvidenceUploadExpert.ANSWERS_FOR_EXPERTS);

  caseProgression.defendantUploadDocuments.expert = uploadDefendantExpertDocuments;

  caseProgression.defendantUploadDocuments.trial = [] as UploadDocumentTypes[];

  const uploadDefendantTrialDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.documentCaseSummaryRes, uploadDefendantTrialDocuments, EvidenceUploadTrial.CASE_SUMMARY);
  convertToUploadDocumentTypes(ccdClaim.documentSkeletonArgumentRes, uploadDefendantTrialDocuments, EvidenceUploadTrial.SKELETON_ARGUMENT);
  convertToUploadDocumentTypes(ccdClaim.documentAuthoritiesRes, uploadDefendantTrialDocuments, EvidenceUploadTrial.AUTHORITIES);
  convertToUploadDocumentTypes(ccdClaim.documentCostsRes, uploadDefendantTrialDocuments, EvidenceUploadTrial.COSTS);
  convertToUploadDocumentTypes(ccdClaim.documentEvidenceForTrialRes, uploadDefendantTrialDocuments, EvidenceUploadTrial.DOCUMENTARY);

  caseProgression.defendantUploadDocuments.trial = uploadDefendantTrialDocuments;
  return caseProgression.defendantUploadDocuments;
};

const claimDocuments =  (ccdClaim: CCDClaim): UploadDocumentTypes[] => {
  const otherManagedDocuments = [] as UploadDocumentTypes[];
  convertToUploadDocumentTypes(ccdClaim.manageDocuments, otherManagedDocuments, OtherManageUpload.OTHER_MANAGE_DOCUMENT);
  return otherManagedDocuments;
};

const withoutPreDocuments =  (ccdClaim: CCDClaim): UploadDocumentTypes[] => {
  const withoutPrejudiceDocuments = [] as UploadDocumentTypes[];
  const combinedPart36RejectionDocuments: UploadEvidenceElementCCD[] = removeDuplicatePart36Documents([
    ...(ccdClaim.documentPart36Rejection ?? []),
    ...(ccdClaim.documentPart36RejectionApp2 ?? []),
    ...(ccdClaim.documentPart36RejectionRes ?? []),
    ...(ccdClaim.documentPart36RejectionRes2 ?? [])]);
  convertToUploadDocumentTypes(combinedPart36RejectionDocuments, withoutPrejudiceDocuments, WithoutPrejudiceUpload.WITHOUT_PREJUDICE_DOCUMENT);
  return withoutPrejudiceDocuments;
};

const removeDuplicatePart36Documents = (part36Documents: UploadEvidenceElementCCD[]): UploadEvidenceElementCCD[] => {
  const seenDocumentUrls = new Set<string>();
  return part36Documents.filter(element => {
    const documentUrl = (element?.value as UploadPart36RejectionDocumentType)?.document?.document_url;
    if (!documentUrl) {
      return true;
    }
    if (seenDocumentUrls.has(documentUrl)) {
      return false;
    }
    seenDocumentUrls.add(documentUrl);
    return true;
  });
};

// Judge Final Orders
const finalOrderDocuments =  (ccdClaim: CCDClaim): FinalOrderDocumentCollection[] => {
  let finalOrderDocumentCollection = [] as FinalOrderDocumentCollection[];
  const finalOrderDocumentList = ccdClaim.finalOrderDocumentCollection;
  if (finalOrderDocumentList != null) {
    for (const ccdElement of finalOrderDocumentList) {
      finalOrderDocumentCollection.push(ccdElement);
    }
  }
  if (finalOrderDocumentCollection.length == 0) {
    finalOrderDocumentCollection = undefined;
  }
  return finalOrderDocumentCollection;
};

const courtOfficerOrders =  (ccdClaim: CCDClaim): FinalOrderDocumentCollection[] => {
  let courtOfficerOrderDocumentCollection = [] as FinalOrderDocumentCollection[];
  const courtOfficerOrderList = ccdClaim.courtOfficersOrders;
  if (courtOfficerOrderList != null) {
    for (const ccdElement of courtOfficerOrderList) {
      courtOfficerOrderDocumentCollection.push(ccdElement);
    }
  }
  if (courtOfficerOrderDocumentCollection.length == 0) {
    courtOfficerOrderDocumentCollection = undefined;
  }
  return courtOfficerOrderDocumentCollection;
};

const convertToUploadDocumentTypes = (ccdList: UploadEvidenceElementCCD[], cuiList: UploadDocumentTypes[],
  documentType: EvidenceUploadDisclosure| EvidenceUploadWitness | EvidenceUploadExpert | EvidenceUploadTrial | OtherManageUpload| WithoutPrejudiceUpload) => {

  if(ccdList != null)
  {
    for(const ccdElement of ccdList)
    {
      const cuiElement: UploadDocumentTypes =
        new UploadDocumentTypes(false, mapCCDElementValue(ccdElement.value), documentType, ccdElement.id);
      cuiList.push(cuiElement);
    }
  }
};

const mapCCDElementValue = (documentType: UploadEvidenceDocumentType | UploadEvidenceWitness | UploadEvidenceExpert | UploadOtherDocumentType | UploadPart36RejectionDocumentType): UploadEvidenceDocumentType | UploadEvidenceWitness | UploadEvidenceExpert | UploadOtherDocumentType | UploadPart36RejectionDocumentType => {

  if(TypesOfEvidenceUploadDocuments.DOCUMENT_TYPE in documentType)
  {
    const document = documentType as UploadEvidenceDocumentType;
    return new UploadEvidenceDocumentType(document?.witnessOptionName, document.typeOfDocument, document.documentIssuedDate, document.documentUpload, document.createdDatetime);
  }
  else if(TypesOfEvidenceUploadDocuments.WITNESS in documentType)
  {
    const document = documentType as UploadEvidenceWitness;
    return new UploadEvidenceWitness(document.witnessOptionName, document.witnessOptionUploadDate, document.witnessOptionDocument, document.createdDatetime);
  }
  else if(TypesOfEvidenceUploadDocuments.EXPERT in documentType)
  {
    const document = documentType as UploadEvidenceExpert;
    return new UploadEvidenceExpert(document.expertOptionName, document.expertOptionExpertise, document.expertOptionExpertises, document.expertOptionOtherParty, document.expertDocumentQuestion, document.expertDocumentAnswer, document.expertOptionUploadDate, document.expertDocument, document.createdDatetime);
  }
  else if(TypesOfEvidenceUploadDocuments.DOCUMENT_LINK in documentType)
  {
    const document = documentType as UploadOtherDocumentType;
    return new UploadOtherDocumentType(document.documentType, document.documentName, document.documentLink, document.createdDatetime);
  }
  else if(TypesOfEvidenceUploadDocuments.DOCUMENT in documentType)
  {
    const document = documentType as UploadPart36RejectionDocumentType;
    return new UploadPart36RejectionDocumentType(document.documentDescription, document.document, document.createdDatetime);
  }
  return documentType;
};
