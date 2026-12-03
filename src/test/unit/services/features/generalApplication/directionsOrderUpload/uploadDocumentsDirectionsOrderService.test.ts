import {Claim} from 'models/claim';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {CaseDocument} from 'models/document/caseDocument';
import {GeneralApplication} from 'models/generalApplication/GeneralApplication';
import {summarySection} from 'models/summaryList/summarySections';
import {
  buildSummarySection, getSummaryList,
} from 'services/features/generalApplication/directionsOrderUpload/uploadDocumentsDirectionsOrderService';
import {FileUpload} from 'models/caseProgression/fileUpload';
import * as draftService from 'modules/draft-store/draftStoreService';
import * as draftServiceGA from 'modules/draft-store/draftGADocumentService';
import {AppRequest} from 'models/AppRequest';

jest.mock('../../../../../../main/modules/draft-store');
jest.mock('../../../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../../../main/app/auth/launchdarkly/launchDarklyClient');
jest.mock('../../../../../../main/modules/draft-store/draftGADocumentService');

describe('Upload Directions Order Document service', () => {
  const mockDataFromStore = jest.spyOn(draftService, 'getCaseDataFromStore');
  const mockGADocDataFromStore = jest.spyOn(draftServiceGA, 'getGADocumentsFromDraftStore');
  let uploadDocuments: UploadGAFiles[];
  beforeEach(() => {
    const claim = new Claim();
    claim.id ='id';
    claim.generalApplication = new GeneralApplication();
    mockDataFromStore.mockResolvedValue(claim);

    uploadDocuments = [
      {
        caseDocument: {
          documentName: 'Directions order1',
          createdBy: 'Applicant',
          documentLink: {
            document_url: 'http://dm-store:8080/documents/95de9948-e563-4692-a642-5cdd5b2a1046',
            document_binary_url: 'http://dm-store:8080/documents/95de9948-e563-4692-a642-5cdd5b2a1046',
            document_filename: 'filename1',
          },
          documentType: null,
          documentSize: 123,
        } as CaseDocument,
        fileUpload: {} as FileUpload,
      },
      {
        caseDocument: {
          documentName: 'Directions order2',
          createdBy: 'Applicant',
          documentLink: {
            document_url: 'http://dm-store:8080/documents/95de9948-e563-4692-a642-5cdd5b2a1047',
            document_binary_url: 'http://dm-store:8080/documents/95de9948-e563-4692-a642-5cdd5b2a1047',
            document_filename: 'filename2',
          },
          documentType: null,
          documentSize: 1223,
        } as CaseDocument,
        fileUpload: {} as FileUpload,
      },
    ];
    mockGADocDataFromStore.mockResolvedValue(uploadDocuments);
  });

  describe('Get SummaryList', () => {
    it('should get Summary List when has content', async () => {
      //Given
      const mockSaveDocument = draftServiceGA.saveGADocumentsInDraftStore as jest.Mock;
      mockSaveDocument.mockResolvedValue(() => { return uploadDocuments; });
      const formattedSummary = summarySection(
        {
          title: '',
          summaryRows: [],
        });
      //When
      await getSummaryList({} as AppRequest, formattedSummary, 'redis-key', '123', '1');
      //Then
      expect(formattedSummary.summaryList.rows[0].key.text).toEqual('Directions order1');
      expect(formattedSummary.summaryList.rows[0].actions.items[0].href).toEqual('/case/123/general-application/1/upload-documents-directions-order?id=1');
      expect(formattedSummary.summaryList.rows[0].actions.items[0].text).toEqual('Remove document');
      expect(formattedSummary.summaryList.rows[1].key.text).toEqual('Directions order2');
      expect(formattedSummary.summaryList.rows[1].actions.items[0].href).toEqual('/case/123/general-application/1/upload-documents-directions-order?id=2');
      expect(formattedSummary.summaryList.rows[1].actions.items[0].text).toEqual('Remove document');
    });

    describe('Build summary Section ', () => {
      it('Should build the summary section: ', () => {
        const result = buildSummarySection(uploadDocuments, '1', '123', 'en');
        expect(result).toHaveLength(1);
        expect(result[0].value.html).toContain('<ul class="no-list-style"><li>Directions order1</li><li>Directions order2</li></ul>');
        expect(result[0].actions.items[0].href).toContain('/case/1/general-application/123/upload-documents-directions-order');
      });
    });
  });
});
