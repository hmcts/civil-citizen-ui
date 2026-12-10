import {
  DocumentType,
  EvidenceUploadDisclosure,
  EvidenceUploadExpert,
  EvidenceUploadTrial,
  EvidenceUploadWitness, OtherManageUpload, WithoutPrejudiceUpload,
} from 'models/document/documentType';
import {CCDClaim} from 'models/civilClaimResponse';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {
  UploadDocuments,
  UploadDocumentTypes,
  UploadEvidenceDocumentType,
  UploadEvidenceElementCCD,
  UploadEvidenceExpert,
  UploadEvidenceWitness,
  UploadOtherDocumentType,
  UploadPart36RejectionDocumentType,
} from 'models/caseProgression/uploadDocumentsType';
import {toCUICaseProgression} from 'services/translation/convertToCUI/convertToCUICaseProgression';
import {
  createCCDClaimForEvidenceUpload,
  mockExpertDocument,
  mockTypeDocument,
  mockUUID,
  mockWitnessDocument,
} from '../../../../utils/caseProgression/mockCCDClaimForEvidenceUpload';
import {Bundle} from 'models/caseProgression/bundles/bundle';
import {FinalOrderDocumentCollection} from 'models/caseProgression/finalOrderDocumentCollectionType';
import {
  mockFinalOrderDocument1,
  mockFinalOrderDocument2,
} from '../../../../utils/caseProgression/mockCCDFinalOrderDocumentCollection';
import {FIXED_DATE} from '../../../../utils/dateUtils';
import {getMockDocument} from '../../../../utils/mockDocument';
import {HasAnythingChangedForm} from 'models/caseProgression/trialArrangements/hasAnythingChangedForm';
import {TrialArrangements, TrialArrangementsDocument} from 'models/caseProgression/trialArrangements/trialArrangements';
import {YesNo, YesNoUpperCamelCase} from 'form/models/yesNo';
import {CaseRole} from 'form/models/caseRoles';
import {ApplyHelpFeesReferenceForm} from 'form/models/caseProgression/hearingFee/applyHelpFeesReferenceForm';

jest.mock('../../../../../main/modules/i18n/languageService', () => ({
  getLanguage: jest.fn().mockReturnValue('en'),
  setLanguage: jest.fn(),
}));

const documentForFinalOrder = {
  id: '1177a9b6-8f66-4241-a00b-0618bfb40733',
  value: {
    createdBy: 'Civil',
    documentLink: {
      category_id: 'finalOrders',
      document_url: 'http://dm-store:8080/documents/20712d13-18c2-4779-b1f4-8b7d3e0312b9',
      document_filename: 'Order_2023-08-17.pdf',
      document_binary_url: 'http://dm-store:8080/documents/20712d13-18c2-4779-b1f4-8b7d3e0312b9/binary'},
    documentName: 'Order_2023-08-17.pdf',
    documentType: DocumentType.JUDGE_FINAL_ORDER,
    documentSize: 21069,
    createdDatetime: FIXED_DATE,
  },
};

const documentTypeAsParameter = new UploadEvidenceDocumentType(undefined,'type', new Date(0), getMockDocument(), new Date(0));
const documentReferredAsParameter = new UploadEvidenceDocumentType('witness name','type', new Date(0), getMockDocument(), new Date(0));
const witnessAsParameter = new UploadEvidenceWitness('witness name', new Date(0), getMockDocument(), new Date(0));
const expertAsParameter = new UploadEvidenceExpert('expert name', 'expertise','expertises','other party', 'document question', 'document answer', new Date(0), getMockDocument(), new Date(0));
const otherDocumentTypeAsParameter = new UploadOtherDocumentType('type', 'name', getMockDocument(), new Date(0));

function getTrialArrangementFilled() {
  const defendantTrialArrangement = new TrialArrangements();
  defendantTrialArrangement.hasAnythingChanged = new HasAnythingChangedForm(YesNo.YES, 'textArea');
  defendantTrialArrangement.isCaseReady = YesNo.YES;
  defendantTrialArrangement.otherTrialInformation = 'other trial info';
  return defendantTrialArrangement;
}

function part36Element(elementId: string, documentId: string): UploadEvidenceElementCCD {
  return {
    id: elementId,
    value: new UploadPart36RejectionDocumentType(`description ${documentId}`, {
      document_url: `http://dm-store:8080/documents/${documentId}`,
      document_filename: `${documentId}.pdf`,
      document_binary_url: `http://dm-store:8080/documents/${documentId}/binary`,
    }, new Date(0)),
  };
}

function withoutPrejudiceDocumentUrls(uploadDocuments: UploadDocuments): string[] {
  return uploadDocuments.withoutPrejudice
    .map(uploadDocument => (uploadDocument.caseDocument as UploadPart36RejectionDocumentType).document.document_url);
}

describe('toCUICaseProgression Part 36 without prejudice documents', () => {
  it('should include documents from all four party fields for claimant and defendant', () => {
    const ccdClaim: CCDClaim = {
      documentPart36Rejection: [part36Element('e1', 'applicant1')],
      documentPart36RejectionApp2: [part36Element('e2', 'applicant2')],
      documentPart36RejectionRes: [part36Element('e3', 'respondent1')],
      documentPart36RejectionRes2: [part36Element('e4', 'respondent2')],
    };

    const actualOutput = toCUICaseProgression(ccdClaim);

    const expectedUrls = ['applicant1', 'applicant2', 'respondent1', 'respondent2']
      .map(documentId => `http://dm-store:8080/documents/${documentId}`);
    expect(withoutPrejudiceDocumentUrls(actualOutput.claimantUploadDocuments)).toEqual(expectedUrls);
    expect(withoutPrejudiceDocumentUrls(actualOutput.defendantUploadDocuments)).toEqual(expectedUrls);
    expect(actualOutput.claimantUploadDocuments.withoutPrejudice
      .every(uploadDocument => uploadDocument.documentType === WithoutPrejudiceUpload.WITHOUT_PREJUDICE_DOCUMENT)).toBe(true);
  });

  it('should show a document once when it is copied to the second party field', () => {
    const ccdClaim: CCDClaim = {
      documentPart36RejectionRes: [part36Element('e1', 'shared')],
      documentPart36RejectionRes2: [part36Element('e2', 'shared')],
      documentPart36Rejection: [part36Element('e3', 'claimant')],
      documentPart36RejectionApp2: [part36Element('e4', 'claimant')],
    };

    const actualOutput = toCUICaseProgression(ccdClaim);

    expect(withoutPrejudiceDocumentUrls(actualOutput.claimantUploadDocuments)).toEqual([
      'http://dm-store:8080/documents/claimant',
      'http://dm-store:8080/documents/shared',
    ]);
  });

  it('should keep caseworker Part 36 documents after party documents', () => {
    const caseworkerDocument = new UploadOtherDocumentType('WITHOUT_PREJUDICE_PART_36_OFFER_OR_REJECTIONS', 'caseworker.pdf', {
      document_url: 'http://dm-store:8080/documents/caseworker',
      document_filename: 'caseworker.pdf',
      document_binary_url: 'http://dm-store:8080/documents/caseworker/binary',
    }, new Date(0));
    const ccdClaim: CCDClaim = {
      documentPart36RejectionRes2: [part36Element('e1', 'respondent2')],
      manageDocuments: [{id: 'm1', value: caseworkerDocument}],
    };

    const actualOutput = toCUICaseProgression(ccdClaim);

    expect(withoutPrejudiceDocumentUrls(actualOutput.claimantUploadDocuments)).toEqual([
      'http://dm-store:8080/documents/respondent2',
      'http://dm-store:8080/documents/caseworker',
    ]);
    expect(actualOutput.claimantUploadDocuments.otherManaged).toEqual([]);
  });
});

describe('toCUICaseProgression', () => {
  it('should convert CCDClaim to CaseProgression', () => {
    const ccdClaim: CCDClaim = createCCDClaimForEvidenceUpload();
    ccdClaim.finalOrderDocumentCollection =
      [new FinalOrderDocumentCollection(mockFinalOrderDocument1.id, mockFinalOrderDocument1.value)];
    ccdClaim.trialReadyApplicant = YesNoUpperCamelCase.YES;
    ccdClaim.trialReadyRespondent1 = YesNoUpperCamelCase.YES;
    ccdClaim.applicantRevisedHearingRequirements = {revisedHearingRequirements: YesNoUpperCamelCase.YES, revisedHearingComments: 'textArea'};
    ccdClaim.respondent1RevisedHearingRequirements = {revisedHearingRequirements: YesNoUpperCamelCase.YES, revisedHearingComments: 'textArea'};
    ccdClaim.applicantHearingOtherComments = {hearingOtherComments: 'other trial info'};
    ccdClaim.respondent1HearingOtherComments = {hearingOtherComments: 'other trial info'};
    ccdClaim.hearingHelpFeesReferenceNumber =  '12341234123';
    ccdClaim.previewCourtOfficerOrder = mockFinalOrderDocument1.value;

    const expectedOutput = createCUIClaim();
    expectedOutput.defendantTrialArrangements = getTrialArrangementFilled();
    expectedOutput.claimantTrialArrangements = getTrialArrangementFilled();
    expectedOutput.courtOfficerOrder = mockFinalOrderDocument1.value;

    const actualOutput = toCUICaseProgression(ccdClaim);
    expect(actualOutput.caseBundles).toEqual(expectedOutput.caseBundles);
  });

  it('should return undefined when CCDClaim is undefined', () => {
    const ccdClaim:CCDClaim = undefined;
    const expectedOutput:CCDClaim = undefined;
    const actualOutput = toCUICaseProgression(ccdClaim);
    expect(actualOutput).toEqual(expectedOutput);
  });

  it('should handle null or undefined properties of CCDClaim', () => {
    const ccdClaim: CCDClaim = {
      documentDisclosureList: undefined,
      documentForDisclosure: undefined,
      documentWitnessStatement: undefined,
      documentWitnessSummary: undefined,
      documentHearsayNotice: undefined,
      documentReferredInStatement: undefined,
      documentExpertReport: undefined,
      documentJointStatement: undefined,
      documentQuestions: undefined,
      documentAnswers: undefined,
      documentCaseSummary: undefined,
      documentSkeletonArgument: undefined,
      documentAuthorities: undefined,
      documentCosts: undefined,
      documentEvidenceForTrial: undefined,
      caseDocumentUploadDate: undefined,
      documentDisclosureListRes: undefined,
      documentForDisclosureRes: undefined,
      documentWitnessStatementRes: undefined,
      documentWitnessSummaryRes: undefined,
      documentHearsayNoticeRes: undefined,
      documentReferredInStatementRes: undefined,
      documentExpertReportRes: undefined,
      documentJointStatementRes: undefined,
      documentQuestionsRes: undefined,
      documentAnswersRes: undefined,
      documentCaseSummaryRes: undefined,
      documentSkeletonArgumentRes: undefined,
      documentAuthoritiesRes: undefined,
      documentCostsRes: undefined,
      documentEvidenceForTrialRes: undefined,
      caseDocumentUploadDateRes: undefined,
      finalOrderDocumentCollection: undefined,
      trialReadyRespondent1: undefined,
      respondent1RevisedHearingRequirements: undefined,
      respondent1HearingOtherComments: undefined,
      trialReadyApplicant: undefined,
    };
    const expectedOutput: CaseProgression = new CaseProgression();
    expectedOutput.caseBundles = [] as Bundle[];
    expectedOutput.defendantLastUploadDate = undefined;
    expectedOutput.claimantLastUploadDate = undefined;
    expectedOutput.claimantUploadDocuments = new UploadDocuments([], [], [], [], [], []);
    expectedOutput.defendantUploadDocuments = new UploadDocuments([], [], [], [], [], []);
    expectedOutput.finalOrderDocumentCollection = undefined;
    expectedOutput.defendantTrialArrangements = undefined;
    expectedOutput.claimantTrialArrangements = undefined;
    const actualOutput = toCUICaseProgression(ccdClaim);
    expect(actualOutput).toEqual(expectedOutput);
  });

  it('should handle partially filled + multiples of same type', () => {
    const ccdClaim: CCDClaim = {
      documentDisclosureList: [{id: 'Claimant', value: mockTypeDocument}, {id: 'Claimant', value: mockTypeDocument}],
      documentWitnessStatement: [{id: 'Claimant', value: mockWitnessDocument}],
      documentExpertReport: [{id: 'Claimant', value: mockExpertDocument}],
      documentCosts: [{id: 'Claimant', value: mockTypeDocument}],
      documentEvidenceForTrial: undefined,
      documentForDisclosureRes: [{id: 'Defendant', value: mockTypeDocument}],
      documentWitnessStatementRes: undefined,
      documentWitnessSummaryRes: [{id: 'Defendant', value: mockWitnessDocument}],
      documentAuthoritiesRes: [{id: 'Defendant', value: mockTypeDocument}],
      finalOrderDocumentCollection: [mockFinalOrderDocument1, mockFinalOrderDocument2],
      trialReadyRespondent1: YesNoUpperCamelCase.YES,
    };
    const expectedOutput: CaseProgression = new CaseProgression();
    expectedOutput.caseBundles = [] as Bundle[];
    expectedOutput.defendantLastUploadDate = undefined;
    expectedOutput.claimantDocuments = undefined;
    expectedOutput.claimantLastUploadDate = undefined;
    expectedOutput.claimantUploadDocuments = new UploadDocuments(
      [new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadDisclosure.DISCLOSURE_LIST, 'Claimant'),
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadDisclosure.DISCLOSURE_LIST, 'Claimant')],
      [new UploadDocumentTypes(false, witnessAsParameter, EvidenceUploadWitness.WITNESS_STATEMENT, 'Claimant')],
      [new UploadDocumentTypes(false, expertAsParameter, EvidenceUploadExpert.EXPERT_REPORT, 'Claimant')],
      [new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.COSTS, 'Claimant')],
      [],
      [],
    );
    expectedOutput.defendantUploadDocuments = new UploadDocuments(
      [new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadDisclosure.DOCUMENTS_FOR_DISCLOSURE, 'Defendant')],
      [new UploadDocumentTypes(false, witnessAsParameter, EvidenceUploadWitness.WITNESS_SUMMARY, 'Defendant')],
      [],
      [new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.AUTHORITIES, 'Defendant')],
      [],
      [],
    );
    expectedOutput.finalOrderDocumentCollection = [(new FinalOrderDocumentCollection(mockFinalOrderDocument1.id,  mockFinalOrderDocument1.value)),
      (new FinalOrderDocumentCollection(mockFinalOrderDocument2.id,  mockFinalOrderDocument2.value))];

    const defendantTrialArrangements = new TrialArrangements();
    defendantTrialArrangements.isCaseReady = YesNo.YES;
    expectedOutput.defendantTrialArrangements = defendantTrialArrangements;
    expectedOutput.requestForReconsiderationDeadline= undefined;
    expectedOutput.requestForReconsiderationDocument= undefined;
    expectedOutput.requestForReconsiderationDocumentRes=undefined;

    const actualOutput = toCUICaseProgression(ccdClaim);
    expect(actualOutput).toEqual(expectedOutput);
  });

  it ('should have trial arrangements for both claimant and defendant', () => {
    //Given
    const claimantTrialArrangementsDocument = new TrialArrangementsDocument();
    claimantTrialArrangementsDocument.id = '1234';
    claimantTrialArrangementsDocument.value = {
      'createdBy': 'Civil',
      'documentLink': {
        'document_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab5',
        'document_filename': 'claimant_Clark_21_June_2022_Trial_Arrangements.pdf',
        'document_binary_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab5/binary',
      },
      'documentName': 'claimant_Clark_21_June_2022_Trial_Arrangements.pdf',
      'documentSize': 56461,
      documentType: DocumentType.TRIAL_READY_DOCUMENT,
      createdDatetime: new Date('2022-06-21T14:15:19'),
      ownedBy: CaseRole.CLAIMANT,
    };
    const defendantTrialArrangementsDocument = new TrialArrangementsDocument();
    defendantTrialArrangementsDocument.id = '2345';
    defendantTrialArrangementsDocument.value = {
      'createdBy': 'Civil',
      'documentLink': {
        'document_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab2',
        'document_filename': 'defendant_Richards_21_June_2022_Trial_Arrangements.pdf',
        'document_binary_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab2/binary',
      },
      'documentName': 'defendant_Richards_21_June_2022_Trial_Arrangements.pdf',
      'documentSize': 56461,
      documentType: DocumentType.TRIAL_READY_DOCUMENT,
      createdDatetime: new Date('2022-06-21T14:15:19'),
      ownedBy: CaseRole.DEFENDANT,
    };
    const ccdClaim: CCDClaim = {
      trialReadyRespondent1: YesNoUpperCamelCase.YES,
      trialReadyApplicant: YesNoUpperCamelCase.NO,
      trialReadyDocuments: [claimantTrialArrangementsDocument, defendantTrialArrangementsDocument],
      manageDocuments: [],
    };
    const expectedOutput: CaseProgression = new CaseProgression();
    expectedOutput.caseBundles = [] as Bundle[];
    expectedOutput.defendantLastUploadDate = undefined;
    expectedOutput.claimantLastUploadDate = undefined;
    expectedOutput.claimantUploadDocuments = new UploadDocuments([], [], [], [], [], []);
    expectedOutput.defendantUploadDocuments = new UploadDocuments([], [], [], [], [], []);
    expectedOutput.finalOrderDocumentCollection = undefined;
    const defendantTrialArrangements = new TrialArrangements();
    defendantTrialArrangements.isCaseReady = YesNo.YES;
    defendantTrialArrangements.trialArrangementsDocument = defendantTrialArrangementsDocument;
    expectedOutput.defendantTrialArrangements = defendantTrialArrangements;
    const claimantTrialArrangements = new TrialArrangements();
    claimantTrialArrangements.trialArrangementsDocument = claimantTrialArrangementsDocument;
    claimantTrialArrangements.isCaseReady = YesNo.NO;
    expectedOutput.claimantTrialArrangements = claimantTrialArrangements;
    //When
    const actualOutput = toCUICaseProgression(ccdClaim);
    //Then
    expect(actualOutput).toEqual(expectedOutput);
  });
});

function createCUIClaim(): CaseProgression {
  const claimantTrialArrangements = new TrialArrangements();
  claimantTrialArrangements.isCaseReady = YesNo.NO;
  const defendantTrialArrangements = new TrialArrangements();
  defendantTrialArrangements.isCaseReady = YesNo.YES;
  return {
    caseBundles: [] as Bundle[],
    claimantUploadDocuments:
      new UploadDocuments(getUploadDocumentList('disclosure'), getUploadDocumentList('witness'), getUploadDocumentList('expert'), getUploadDocumentList('trial'), getUploadDocumentList('other')),
    defendantUploadDocuments:
      new UploadDocuments(getUploadDocumentList('disclosure'), getUploadDocumentList('witness'), getUploadDocumentList('expert'), getUploadDocumentList('trial'), getUploadDocumentList('other')),
    claimantLastUploadDate: new Date('1970-01-01T00:00:00.000Z'),
    defendantLastUploadDate: new Date('1970-01-01T00:00:00.000Z'),
    finalOrderDocumentCollection: getFinalOrderDocumentCollection(),
    defendantTrialArrangements: defendantTrialArrangements,
    claimantTrialArrangements: claimantTrialArrangements,
    helpFeeReferenceNumberForm: new ApplyHelpFeesReferenceForm(YesNo.YES, '12341234123'),
  } as CaseProgression;
}

function getUploadDocumentList(documentCategory: string): UploadDocumentTypes[] {

  const uploadDocumentTypes = [] as UploadDocumentTypes[];

  switch(documentCategory) {
    case 'disclosure':
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadDisclosure.DISCLOSURE_LIST, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadDisclosure.DOCUMENTS_FOR_DISCLOSURE, mockUUID),
      );
      break;
    case 'witness':
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, witnessAsParameter, EvidenceUploadWitness.WITNESS_STATEMENT, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, witnessAsParameter, EvidenceUploadWitness.WITNESS_SUMMARY, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false,witnessAsParameter,  EvidenceUploadWitness.NOTICE_OF_INTENTION, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentReferredAsParameter, EvidenceUploadWitness.DOCUMENTS_REFERRED, mockUUID),
      );
      break;
    case 'expert':
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, expertAsParameter, EvidenceUploadExpert.EXPERT_REPORT, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, expertAsParameter, EvidenceUploadExpert.STATEMENT, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, expertAsParameter, EvidenceUploadExpert.QUESTIONS_FOR_EXPERTS, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, expertAsParameter, EvidenceUploadExpert.ANSWERS_FOR_EXPERTS, mockUUID),
      );
      break;
    case 'trial':
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.CASE_SUMMARY, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.SKELETON_ARGUMENT, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.AUTHORITIES, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.COSTS, mockUUID),
      );
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, documentTypeAsParameter, EvidenceUploadTrial.DOCUMENTARY, mockUUID),
      );
      break;
    case 'other':
      uploadDocumentTypes.push(
        new UploadDocumentTypes(false, otherDocumentTypeAsParameter, OtherManageUpload.OTHER_MANAGE_DOCUMENT, mockUUID));
      break;
  }
  return uploadDocumentTypes;
}

function getFinalOrderDocumentCollection() : FinalOrderDocumentCollection[] {
  const finalOrderDocumentCollection = [] as FinalOrderDocumentCollection[];
  finalOrderDocumentCollection.push( new FinalOrderDocumentCollection(documentForFinalOrder.id, documentForFinalOrder.value));
  return finalOrderDocumentCollection;
}
