import {
  getMockEmptyUploadDocumentsUserForm,
  getMockFullUploadDocumentsUserForm,
} from '../../../../../utils/caseProgression/mockEvidenceUploadSections';
import {
  getDisclosureSummarySection,
  getExpertSummarySection, getTrialSummarySection,
  getWitnessSummarySection,
} from 'services/features/caseProgression/checkYourAnswers/buildEvidenceUploadedSummaryRows';
import {SummarySection, SummarySections} from 'models/summaryList/summarySections';
import {SummaryList, SummaryRow} from 'models/summaryList/summaryList';
import {
  getDocumentReferredToSummaryRow,
  getDocumentTypeSummaryRow, getExpertEvidenceSummaryRow, getExpertOtherPartySummaryRow, getFileOnlySummaryRow,
  getWitnessEvidenceSummaryRow, mockDateValue,
} from '../../../../../utils/caseProgression/mockEvidenceUploadSummaryRows';
import {WitnessSection, WitnessSummarySection} from 'models/caseProgression/uploadDocumentsUserForm';
import {t} from 'i18next';
const {Logger} = require('@hmcts/nodejs-logging');
jest.mock('i18next');

const mockTranslate = jest.mocked(t);
mockTranslate.mockImplementation((textToTranslate) => {
  return textToTranslate;
});
const logger = Logger.getLogger('buildEvidenceUploadedSummaryRows');
const loggerSpy = jest.spyOn(logger, 'warn').mockImplementation();
const skippedMessage = 'Skipping evidence upload row with missing document link';

describe('buildEvidenceUploadedSummaryRows', () => {

  describe('getWitnessSummary', () => {
    test('should return summary rows for all claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      const expectedWitnessEvidenceSection = {} as SummarySections;
      expectedWitnessEvidenceSection.sections = [] as SummarySection[];
      const witnessSummarySection = {} as SummarySection;
      witnessSummarySection.summaryList = {} as SummaryList;
      witnessSummarySection.summaryList.rows = [
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.SUMMARY'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_SUMMARY', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.SUMMARY'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_SUMMARY', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.NOTICE'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.NOTICE'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getDocumentReferredToSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.DOCUMENT'+' '+1,  '1234'),
        getDocumentReferredToSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.DOCUMENT'+' '+2,  '1234'),
      ] as SummaryRow[];
      expectedWitnessEvidenceSection.sections.push(witnessSummarySection);

      expect(actualSummaryRows.sections[0]).toEqual(expectedWitnessEvidenceSection.sections[0]);
    });

    test('should log warning when document link is undefined', () => {
      //given
      loggerSpy.mockClear();
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      for( const documentRef of uploadDocumentsUserForm.documentsReferred) {
        documentRef.caseDocuments.forEach((caseDocument) => { caseDocument.documentLink = undefined; });
      }
      //when
      const actualSummaryRows = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      const expectedWitnessEvidenceSection = {} as SummarySections;
      expectedWitnessEvidenceSection.sections = [] as SummarySection[];
      const witnessSummarySection = {} as SummarySection;
      witnessSummarySection.summaryList = {} as SummaryList;
      witnessSummarySection.summaryList.rows = [
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.SUMMARY'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_SUMMARY', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.SUMMARY'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_SUMMARY', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.NOTICE'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
        getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.NOTICE'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'),
      ] as SummaryRow[];
      expectedWitnessEvidenceSection.sections.push(witnessSummarySection);
      expect(actualSummaryRows.sections[0]).toEqual(expectedWitnessEvidenceSection.sections[0]);
      expect(loggerSpy).toHaveBeenCalledTimes(2);
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('Section: PAGES.UPLOAD_DOCUMENTS.WITNESS.DOCUMENT'));
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('DocumentLink present: false'));
    });

    test('should return no summary rows for claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockEmptyUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actualSummaryRows.sections[0]).toBeUndefined();
    });

    test('should skip null witness statement items', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      uploadDocumentsUserForm.witnessStatement = [null, ...uploadDocumentsUserForm.witnessStatement];
      //when
      const actual = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actual.sections[0].summaryList.rows).toHaveLength(8);
    });

    test('should show empty date when date input fields are missing', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      uploadDocumentsUserForm.witnessStatement[0] = {
        ...uploadDocumentsUserForm.witnessStatement[0],
        dateInputFields: undefined,
      } as WitnessSection;
      //when
      const actual = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      const rows = actual.sections[0].summaryList.rows;
      expect(rows).toHaveLength(8);
      expect(rows[0].value.html).toContain('PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT</span></br><hr');
      expect(rows[0].value.html).not.toContain(mockDateValue);
      expect(rows[1]).toEqual(getWitnessEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT 2', 'PAGES.UPLOAD_DOCUMENTS.WITNESS.DATE_STATEMENT', '1234'));
    });

    test('should log section without document name when witness document link is missing', () => {
      //given
      loggerSpy.mockClear();
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      uploadDocumentsUserForm.witnessStatement[0] = {
        ...uploadDocumentsUserForm.witnessStatement[0],
        caseDocuments: [{
          ...uploadDocumentsUserForm.witnessStatement[0].caseDocuments[0],
          documentLink: undefined,
        }],
      } as WitnessSection;
      //when
      const actual = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actual.sections[0].summaryList.rows).toHaveLength(7);
      expect(loggerSpy).toHaveBeenCalledTimes(1);
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining(skippedMessage));
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('ClaimId: 1234'));
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('Section: PAGES.UPLOAD_DOCUMENTS.WITNESS.STATEMENT'));
      expect(loggerSpy).toHaveBeenCalledWith(expect.not.stringContaining('test.png'));
    });

    test('should report document link present when only the binary url is missing', () => {
      //given
      loggerSpy.mockClear();
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      uploadDocumentsUserForm.witnessSummary[0] = {
        ...uploadDocumentsUserForm.witnessSummary[0],
        caseDocuments: [{
          ...uploadDocumentsUserForm.witnessSummary[0].caseDocuments[0],
          documentLink: {
            ...uploadDocumentsUserForm.witnessSummary[0].caseDocuments[0].documentLink,
            document_binary_url: undefined,
          },
        }],
      } as WitnessSummarySection;
      //when
      const actual = getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actual.sections[0].summaryList.rows).toHaveLength(7);
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('Section: PAGES.UPLOAD_DOCUMENTS.WITNESS.SUMMARY'));
      expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('DocumentLink present: true'));
    });

    test('should not log when all witness documents have links', () => {
      //given
      loggerSpy.mockClear();
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      getWitnessSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(loggerSpy).not.toHaveBeenCalled();
    });
  });
  describe('getExpertSummary', () => {
    test('should return summary rows for all claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getExpertSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      const expectedExpertEvidenceSection = {} as SummarySections;
      expectedExpertEvidenceSection.sections = [] as SummarySection[];
      const expertSummarySection = {} as SummarySection;
      expertSummarySection.summaryList = {} as SummaryList;
      expertSummarySection.summaryList.rows = [
        getExpertEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERT_REPORT'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERT_NAME','PAGES.UPLOAD_DOCUMENTS.EXPERT.DATE_REPORT_WAS', '1234'),
        getExpertEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERT_REPORT'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERT_NAME','PAGES.UPLOAD_DOCUMENTS.EXPERT.DATE_REPORT_WAS', '1234'),
        getExpertEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.JOINT_STATEMENT'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERTS_NAMES','PAGES.UPLOAD_DOCUMENTS.DATE', '1234'),
        getExpertEvidenceSummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.JOINT_STATEMENT'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.EXPERTS_NAMES','PAGES.UPLOAD_DOCUMENTS.DATE', '1234'),
        getExpertOtherPartySummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.QUESTIONS_FOR_OTHER'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.NAME_DOCUMENT_YOU', '1234'),
        getExpertOtherPartySummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.QUESTIONS_FOR_OTHER'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.NAME_DOCUMENT_YOU', '1234'),
        getExpertOtherPartySummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.ANSWERS_TO_QUESTIONS'+' '+1, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.NAME_DOCUMENT_WITH', '1234'),
        getExpertOtherPartySummaryRow('PAGES.UPLOAD_DOCUMENTS.EXPERT.ANSWERS_TO_QUESTIONS'+' '+2, 'PAGES.UPLOAD_DOCUMENTS.EXPERT.NAME_DOCUMENT_WITH', '1234'),
      ] as SummaryRow[];
      expectedExpertEvidenceSection.sections.push(expertSummarySection);

      expect(actualSummaryRows.sections[0]).toEqual(expectedExpertEvidenceSection.sections[0]);
    });
    test('should return no summary rows for claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockEmptyUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getExpertSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actualSummaryRows.sections[0]).toBeUndefined();
    });
  });
  describe('getDisclosureSummary', () => {
    test('should return summary rows for all claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getDisclosureSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      const expectedDisclosureEvidenceSection = {} as SummarySections;
      expectedDisclosureEvidenceSection.sections = [] as SummarySection[];
      const disclosureSummarySection = {} as SummarySection;
      disclosureSummarySection.summaryList = {} as SummaryList;
      disclosureSummarySection.summaryList.rows = [
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.DISCLOSURE.DISCLOSURE_DOCUMENTS'+' '+1,  '1234'),
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.DISCLOSURE.DISCLOSURE_DOCUMENTS'+' '+2,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.DISCLOSURE.DISCLOSURE_LIST'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.DISCLOSURE.DISCLOSURE_LIST'+' '+2,  '1234'),
      ] as SummaryRow[];
      expectedDisclosureEvidenceSection.sections.push(disclosureSummarySection);

      expect(actualSummaryRows.sections[0]).toEqual(expectedDisclosureEvidenceSection.sections[0]);
    });

    test('should return no summary rows for claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockEmptyUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getDisclosureSummarySection(uploadDocumentsUserForm, '1234', 'en');
      //then
      expect(actualSummaryRows.sections[0]).toBeUndefined();
    });
  });
  describe('getTrialSummary', () => {
    test('should return summary rows for all small claims claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getTrialSummarySection(uploadDocumentsUserForm, true, '1234', 'en');
      //then
      const expectedDisclosureEvidenceSection = {} as SummarySections;
      expectedDisclosureEvidenceSection.sections = [] as SummarySection[];
      const disclosureSummarySection = {} as SummarySection;
      disclosureSummarySection.summaryList = {} as SummaryList;
      disclosureSummarySection.summaryList.rows = [
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.HEARING.DOCUMENTARY'+' '+1,  '1234'),
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.HEARING.DOCUMENTARY'+' '+2,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.LEGAL'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.LEGAL'+' '+2,  '1234'),
      ] as SummaryRow[];
      expectedDisclosureEvidenceSection.sections.push(disclosureSummarySection);

      expect(actualSummaryRows.sections[0]).toEqual(expectedDisclosureEvidenceSection.sections[0]);
    });
    test('should return summary rows for all fast track claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockFullUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getTrialSummarySection(uploadDocumentsUserForm, false, '1234', 'en');
      //then
      const expectedDisclosureEvidenceSection = {} as SummarySections;
      expectedDisclosureEvidenceSection.sections = [] as SummarySection[];
      const disclosureSummarySection = {} as SummarySection;
      disclosureSummarySection.summaryList = {} as SummaryList;
      disclosureSummarySection.summaryList.rows = [
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.CASE_SUMMARY'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.CASE_SUMMARY'+' '+2,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.SKELETON'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.SKELETON'+' '+2,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.LEGAL'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.LEGAL'+' '+2,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.COSTS'+' '+1,  '1234'),
        getFileOnlySummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.COSTS'+' '+2,  '1234'),
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.DOCUMENTARY'+' '+1,  '1234'),
        getDocumentTypeSummaryRow('PAGES.UPLOAD_DOCUMENTS.TRIAL.DOCUMENTARY'+' '+2,  '1234'),
      ] as SummaryRow[];
      expectedDisclosureEvidenceSection.sections.push(disclosureSummarySection);

      expect(actualSummaryRows.sections[0]).toEqual(expectedDisclosureEvidenceSection.sections[0]);
    });

    test('should return summary rows for all fast track claimant values', () => {
      //given
      const uploadDocumentsUserForm = getMockEmptyUploadDocumentsUserForm();
      //when
      const actualSummaryRows = getTrialSummarySection(uploadDocumentsUserForm, false, '1234', 'en');
      //then
      expect(actualSummaryRows.sections[0]).toBeUndefined();
    });
  });
});
