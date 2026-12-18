import axios, {AxiosInstance, AxiosResponse} from 'axios';
import {CCDClaim, CivilClaimResponse, ClaimFeeData} from 'common/models/civilClaimResponse';
import config from 'config';
import {
  CIVIL_SERVICE_CALCULATE_DEADLINE,
  CIVIL_SERVICE_CASES_URL,
  CIVIL_SERVICE_CLAIMANT, CIVIL_SERVICE_CREATE_SCENARIO_DASHBOARD_URL, CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL,
  CIVIL_SERVICE_FEES_RANGES, CIVIL_SERVICE_RECORD_NOTIFICATION_CLICK_URL,
  CIVIL_SERVICE_SUBMIT_EVENT, CIVIL_SERVICE_UPDATE_TASK_STATUS_URL,
  CIVIL_SERVICE_UPLOAD_DOCUMENT_URL,
} from 'client/civilServiceUrls';
import {PartyType} from 'common/models/partyType';
import {mockClaim} from '../../../utils/mockClaim';

import {CaseState} from 'common/form/models/claimDetails';
import {CourtLocation} from 'common/models/courts/courtLocations';
import {TestMessages} from '../../../utils/errorMessageTestConstants';
import {CivilServiceClient} from 'client/civilServiceClient';
import {CallbackError} from 'client/common/error/callbackError';
import {CaseDocument} from 'models/document/caseDocument';

import {FileUpload} from 'models/caseProgression/fileUpload';
import {FileResponse} from 'models/FileResponse';
import {FileStreamResponse} from 'models/FileStreamResponse';
import {Readable} from 'stream';
import {documentIdExtractor} from 'common/utils/stringUtils';
import {CaseRole} from 'form/models/caseRoles';
import {Claim} from 'models/claim';
import {YesNoUpperCamelCase} from 'form/models/yesNo';
import {CCDPaymentOption} from 'models/ccdResponse/ccdPaymentOption';
import {RepaymentDecisionType} from 'models/claimantResponse/RepaymentDecisionType';
import {CCDClaimantProposedPlan} from 'models/claimantResponse/ClaimantProposedPlan';
import {PaymentInformation} from 'models/feePayment/paymentInformation';
import {FeeType} from 'form/models/helpWithFees/feeType';
import {AppRequest} from 'common/models/AppRequest';
import {req} from '../../../utils/UserDetails';
import { ApplicationTypeOption } from 'models/generalApplication/applicationType';
import {CaseEvent} from 'models/events/caseEvent';
import {ClaimUpdate} from 'models/events/eventDto';
import {CCDGeneralApplication} from 'models/gaEvents/eventDto';
import {isUserCaseRolesSessionCacheEnabled} from '../../../../main/app/auth/launchdarkly/launchDarklyClient';
import {MissingPaymentReferenceError} from 'common/utils/routeParamUtils';
import * as caseReferenceCookie from 'modules/cookie/caseReferenceCookie';
import civilClaim from '../../../utils/mocks/civilClaimResponseMock.json';

jest.mock('axios');
jest.mock('applicationinsights', () => ({
  defaultClient: {trackException: jest.fn()},
}));
jest.mock('../../../../main/app/auth/launchdarkly/launchDarklyClient');
const isUserCaseRolesSessionCacheEnabledMock = isUserCaseRolesSessionCacheEnabled as jest.Mock;
const mockedAxios = axios as jest.Mocked<typeof axios>;
const baseUrl: string = config.get('baseUrl');
const appReq = <AppRequest>req;
appReq.params = {id: '12345'};
appReq.locals = {
  env: 'test',
  lang: 'en',
};
appReq.session = {
  user: {
    accessToken: '54321',
    idToken: '12345',
    id: '1',
    email: 'test@user.com',
    givenName: 'Test',
    familyName: 'User',
    roles: undefined,
  },
  id: 'id',
  cookie: undefined,
  regenerate: undefined,
  reload: undefined,
  resetMaxAge: undefined,
  save: undefined,
  touch: undefined,
  destroy: undefined,
  lang: undefined,
  previousUrl: undefined,
  claimId: '12345',
  taskLists: undefined,
  assignClaimURL: undefined,
  claimIssueTasklist: false,
  firstContact: undefined,
  fileUpload: undefined,
  issuedAt: 150,
  dashboard: undefined,
  qmShareConfirmed: false,
};
const ccdClaim : CCDClaim = {
  legacyCaseReference : '000MC003',
  applicant1 : {
    companyName: undefined,
    individualDateOfBirth: undefined,
    organisationName: undefined,
    partyEmail: undefined,
    partyPhone: undefined,
    primaryAddress: undefined,
    soleTraderDateOfBirth: undefined,
    soleTraderFirstName: undefined,
    soleTraderLastName: undefined,
    soleTraderTitle: undefined,
    soleTraderTradingAs: undefined,
    individualTitle: 'Mrs',
    individualLastName: 'Clark',
    individualFirstName: 'Jane',
    type: PartyType.INDIVIDUAL,
  },
  claimantUserDetails: {
    email: 'email',
    id: '1',
  },
};

const ccdClaimTrialArrangements : CCDClaim = {
  legacyCaseReference : '000MC003',
  trialReadyRespondent1: YesNoUpperCamelCase.YES,
  respondent1HearingOtherComments: {hearingOtherComments: 'Other comments'},
  respondent1RevisedHearingRequirements: {revisedHearingRequirements: YesNoUpperCamelCase.YES, revisedHearingComments: 'revised'},
};

const missingIdentity = ['session', 'user'] as const;

const createClientAndRequest = (missing?: 'session' | 'user') => {
  const get = jest.fn();
  const post = jest.fn();
  mockedAxios.create.mockReturnValueOnce({get, post, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
  const user = missing === 'user' ? undefined : {id: 'user-1', accessToken: 'token'};
  const request = {
    params: {id: '42'},
    session: missing === 'session' ? undefined : {user},
  } as unknown as AppRequest;
  return {client: new CivilServiceClient(baseUrl), request, get, post};
};

describe('Civil Service Client', () => {
  describe('get dashboard claims for claimant', () => {
    it('should return claimant claims successfully', async () => {
      //Given
      const data = require('../../../utils/mocks/claimantClaimsMock.json');
      const mockGet = jest.fn().mockResolvedValue({data: data});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claimantDashboardItems = await civilServiceClient.getClaimsForClaimant(appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockGet.mock.calls[0][0]).toContain(CIVIL_SERVICE_CLAIMANT);
      expect(claimantDashboardItems.claims.length).toEqual(1);
      expect(claimantDashboardItems.claims[0].claimNumber).toEqual(data.claims[0].claimNumber);
      expect(claimantDashboardItems.claims[0].claimantName).toEqual(data.claims[0].claimantName);
      expect(claimantDashboardItems.claims[0].defendantName).toEqual(data.claims[0].defendantName);
      expect(claimantDashboardItems.claims[0].claimAmount).toEqual(data.claims[0].claimAmount);
      expect(claimantDashboardItems.claims[0].responseDeadline).toEqual(data.claims[0].responseDeadline);
    });

    it.each([
      {page: '2', expected: '2'},
      {page: 3, expected: '3'},
      {page: ['2', '3'], expected: '2,3'},
      {page: {page: '4'}, expected: '1'},
      {page: ['2', {page: '4'}], expected: '1'},
    ])('uses page $expected for claimantPage=$page', async ({page, expected}) => {
      const {client, request, get} = createClientAndRequest();
      Object.assign(request, {query: {claimantPage: page, defendantPage: '8'}});
      get.mockResolvedValueOnce({data: {claims: [], totalPages: 9}});

      await client.getClaimsForClaimant(request);

      expect(get).toHaveBeenCalledWith(`/cases/claimant/user-1?page=${expected}`, client.getConfig(request));
    });
  });
  describe('retrieveByDefendantId', () => {
    it('should retrieve cases successfully', async () => {
      //Given
      const mockResponse: CivilClaimResponse = {
        id: '1',
        case_data: ccdClaim,
        last_modified: new Date(),
        state: CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT,
      };

      const mockPost = jest.fn().mockResolvedValue({data: {cases: [mockResponse]}});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const actualClaims: CivilClaimResponse[] = await civilServiceClient.retrieveByDefendantId(appReq);

      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_CASES_URL);
      expect(actualClaims.length).toEqual(1);
      expect(actualClaims[0].case_data.legacyCaseReference).toEqual('000MC003');
      expect(actualClaims[0].case_data.applicant1?.individualFirstName).toEqual('Jane');
      expect(actualClaims[0].case_data.applicant1?.individualLastName).toEqual('Clark');
    });

    it('keeps CCD party fields in defendant search results', async () => {
      const {client, request, post} = createClientAndRequest();
      const applicant1 = {type: PartyType.INDIVIDUAL, individualFirstName: 'Jo', individualLastName: 'Jones'};
      post.mockResolvedValueOnce({data: {cases: [{id: '42', case_data: {applicant1}}]}});

      const [result] = await client.retrieveByDefendantId(request);

      expect(result).toBeInstanceOf(CivilClaimResponse);
      expect(result.id).toBe('42');
      expect(result.case_data).toBeInstanceOf(Claim);
      expect(result.case_data.applicant1).toEqual(applicant1);
    });
  });
  describe('retrieveClaimDetails request-scoped cache', () => {
    it('should reuse cached claim details promise for repeated calls in the same request', async () => {
      const mockGet = jest.fn()
        .mockResolvedValueOnce({
          data: {
            id: '1',
            case_data: ccdClaim,
            state: CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT,
            last_modified: new Date(),
          },
        })
        .mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});
      mockedAxios.create.mockReturnValueOnce({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.claimDetailsRequestCache = undefined;

      await civilServiceClient.retrieveClaimDetails('1', appReq);
      await civilServiceClient.retrieveClaimDetails('1', appReq);

      expect(mockGet).toHaveBeenCalledTimes(2);
    });
  });
  describe('getFeeRanges', () => {
    it('should return fee ranges successfully', async () => {
      //Given
      const data = require('../../../utils/mocks/feeRangesMock.json');
      const mockGet = jest.fn().mockResolvedValue({data: data});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const feeRanges = await civilServiceClient.getFeeRanges(appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockGet.mock.calls[0][0]).toEqual(CIVIL_SERVICE_FEES_RANGES);
      expect(feeRanges.value.length).toBeLessThan(data.length);
      expect(feeRanges.value[0].minRange).toEqual(data[0].min_range);
      expect(feeRanges.value[0].maxRange).toEqual(data[0].max_range);
    });
  });

  describe('getHearingAmount', () => {
    it('returns the hearing fee for the requested amount', async () => {
      const {client, request, get} = createClientAndRequest();
      const fee = {calculatedAmountInPence: '2700', code: 'FEE0440', version: '1'};
      get.mockResolvedValueOnce({data: fee});

      await expect(client.getHearingAmount(150, request)).resolves.toEqual(fee);
      expect(get).toHaveBeenCalledWith('/fees/hearing/150', client.getConfig(request));
    });
  });

  describe('uploadDocument', () => {
    const mockBuffer = Buffer.from('<Buffer 25 50 44 73 5b 20 32 20 30 20 52 20 20 34 20 30 20 52 20>');
    const mockFile : FileUpload = {  fieldname: 'field',
      originalname: 'name',
      mimetype: 'mimetype',
      buffer: mockBuffer,
      size: 12345,
    };

    const upload: FileUpload = {
      fieldname: 'file',
      originalname: 'evidence.pdf',
      mimetype: 'application/pdf',
      buffer: new Uint8Array([0, 128, 255]).buffer,
      size: 3,
    };

    it('should upload document successfully', async () => {
      //Given
      const mockCaseDocument: CaseDocument = <CaseDocument>{  createdBy: 'test',
        documentLink: {document_url: '', document_binary_url:'', document_filename:''},
        documentName: 'name',
        documentType: null,
        documentSize: 12345,
        createdDatetime: new Date()};

      const mockPost = jest.fn().mockResolvedValue({data: mockCaseDocument});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //When
      const actualCaseDocument: CaseDocument = await civilServiceClient.uploadDocument(appReq, mockFile);
      //Then
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_UPLOAD_DOCUMENT_URL);
      expect(actualCaseDocument.documentName).toEqual(mockCaseDocument.documentName);
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
        responseEncoding: 'binary',
        responseType: 'arraybuffer',
      });
    });
    it('should upload document successfully when response is utf-8', async () => {
      //Given
      const encoder = new TextEncoder();
      const mockCaseDocument: CaseDocument = <CaseDocument>{  createdBy: 'test',
        documentLink: {document_url: '', document_binary_url:'', document_filename:''},
        documentName: 'name',
        documentType: null,
        documentSize: 12345,
        createdDatetime: new Date()};
      const mockPostUTF8 = jest.fn().mockResolvedValue({data: encoder.encode(JSON.stringify(mockCaseDocument))});
      mockedAxios.create.mockReturnValueOnce({post: mockPostUTF8} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //When
      const actualCaseDocument: CaseDocument = await civilServiceClient.uploadDocument(appReq, mockFile);
      //Then
      expect(mockPostUTF8.mock.calls[0][0]).toEqual(CIVIL_SERVICE_UPLOAD_DOCUMENT_URL);
      expect(actualCaseDocument.documentName).toEqual(mockCaseDocument.documentName);
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
        responseEncoding: 'binary',
        responseType: 'arraybuffer',
      });
    });
    it('should return error', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({status: 500});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.uploadDocument(appReq, mockFile)).rejects.toThrow(TestMessages.DOCUMENT_UPLOAD_UNSUCCESSFUL);
    });

    it('sends the original filename and all bytes of an ArrayBuffer upload', async () => {
      const {client, request, post} = createClientAndRequest();
      post.mockResolvedValueOnce({data: {documentName: upload.originalname}});

      await client.uploadDocument(request, upload);

      const form: FormData = post.mock.calls[0][1];
      const file = form.get('file') as File;
      expect(file.name).toBe(upload.originalname);
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array(upload.buffer));
    });

    it.each(missingIdentity)('propagates authentication failures on document uploads without a %s', async (missing) => {
      const {client, request, post} = createClientAndRequest(missing);
      const failure = new Error('Unauthorised');
      post.mockRejectedValueOnce(failure);
      await expect(client.uploadDocument(request, upload)).rejects.toBe(failure);
    });
  });
  describe('deleteDocument', () => {
    it('should send a delete request for the document id', async () => {
      const mockDelete = jest.fn().mockResolvedValue({status: 204});
      mockedAxios.create.mockReturnValueOnce({delete: mockDelete} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      await civilServiceClient.deleteDocument(appReq, 'abc-123');

      expect(mockDelete.mock.calls[0][0]).toEqual('/case/document/abc-123');
    });

    it('should throw when the delete fails', async () => {
      const mockDelete = jest.fn().mockRejectedValue(new Error('403'));
      mockedAxios.create.mockReturnValueOnce({delete: mockDelete} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      await expect(civilServiceClient.deleteDocument(appReq, 'abc-123')).rejects.toThrow();
    });
  });
  describe('retrieveDocument', () => {
    it('should download document successfully', async () => {
      //Given
      const mockDocumentDetails = mockClaim.systemGeneratedCaseDocuments[0].value;
      const mockResponse = Buffer.from('test');
      const mockData = {
        data: mockResponse,
        headers: {
          'content-type': 'application/json',
          'original-file-name': 'example.json',
        }};

      const mockGet = jest.fn().mockResolvedValue(mockData);

      const documentId: string = documentIdExtractor(mockDocumentDetails.documentLink.document_binary_url);

      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      const { data: byteArrayMock, headers: { 'content-type': contentType, 'original-file-name': originalFilename } } = mockData;
      const fileResponseExpected = new FileResponse(
        contentType,
        originalFilename,
        byteArrayMock,
      );

      //When
      const fileResponse: FileResponse = await civilServiceClient.retrieveDocument(appReq, documentId);

      //Then
      expect(mockGet.mock.calls[0][0]).toEqual(CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL.replace(':documentId', documentId));
      expect(fileResponse).toEqual(fileResponseExpected);
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
        responseEncoding: 'binary',
        responseType: 'arraybuffer',
      });
    });

    it('should normalise non-string response headers when downloading document', async () => {
      //Given
      const mockResponse = Buffer.from('test');
      const mockData = {
        data: mockResponse,
        headers: {
          'content-type': ['application/json', 'charset=utf-8'],
          'original-file-name': 12345,
        }};

      const mockGet = jest.fn().mockResolvedValue(mockData);
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //When
      const fileResponse: FileResponse = await civilServiceClient.retrieveDocument(appReq, 'document-id');

      //Then
      expect(fileResponse.contentType).toEqual('application/json, charset=utf-8');
      expect(fileResponse.fileName).toEqual('12345');
    });

    it('should return empty response header value when header is missing', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: Buffer.from('test'), headers: {}});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //When
      const fileResponse: FileResponse = await civilServiceClient.retrieveDocument(appReq, 'document-id');

      //Then
      expect(fileResponse.contentType).toEqual('');
      expect(fileResponse.fileName).toEqual('');
    });

    it('should return error', async () => {
      //Given
      const mockDocumentDetails = mockClaim.systemGeneratedCaseDocuments[0].value;
      const documentId: string = documentIdExtractor(mockDocumentDetails.documentLink.document_binary_url);
      const mockGet = jest.fn().mockRejectedValueOnce({ status: 404 });

      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.retrieveDocument(appReq, documentId)).rejects.toEqual({'status': 404});
    });
  });
  describe('retrieveDocumentStream', () => {
    it('should request the document as a stream', async () => {
      //Given
      const mockStream = Readable.from(['test']);
      const mockGet = jest.fn().mockResolvedValue({
        data: mockStream,
        headers: {
          'content-type': 'application/pdf',
          'original-file-name': 'example.pdf',
          'content-length': '4',
        }});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //When
      const fileResponse: FileStreamResponse = await civilServiceClient.retrieveDocumentStream(appReq, 'document-id');

      //Then
      expect(mockGet.mock.calls[0][0]).toEqual(CIVIL_SERVICE_DOWNLOAD_DOCUMENT_URL.replace(':documentId', 'document-id'));
      expect(mockGet.mock.calls[0][1].responseType).toEqual('stream');
      expect(fileResponse).toEqual(new FileStreamResponse('application/pdf', 'example.pdf', '4', mockStream));
    });

    it('should return error', async () => {
      //Given
      const mockGet = jest.fn().mockRejectedValueOnce({ status: 404 });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.retrieveDocumentStream(appReq, 'document-id')).rejects.toEqual({'status': 404});
    });

    it('should destroy the error response stream', async () => {
      //Given
      const errorBody = Readable.from(['not found']);
      const error = {response: {status: 404, data: errorBody}};
      const mockGet = jest.fn().mockRejectedValueOnce(error);
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.retrieveDocumentStream(appReq, 'document-id')).rejects.toBe(error);
      expect(errorBody.destroyed).toBe(true);
    });

    it('preserves a stream rejection with no error object or response to dispose', async () => {
      const {client, request, get} = createClientAndRequest();
      get.mockRejectedValueOnce(null);
      await expect(client.retrieveDocumentStream(request, 'doc')).rejects.toBeNull();
    });
  });
  describe('submitDefendantResponseEvent', () => {
    it('should submit defendant response successfully', async () => {
      //Given
      const mockResponse = new CivilClaimResponse();
      mockResponse.id = '1';
      mockResponse.case_data = ccdClaim;
      mockResponse.state = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;

      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitDefendantResponseEvent('123', {}, appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.applicant1.partyDetails.title).toEqual(mockClaim.applicant1.partyDetails.title);
      expect(claim.applicant1.partyDetails.firstName).toEqual(mockClaim.applicant1.partyDetails.firstName);
      expect(claim.applicant1.partyDetails.lastName).toEqual(mockClaim.applicant1.partyDetails.lastName);
    });
    it('should throw error when there is an error with api', async () => {
      //Given
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toThrow('error');
    });
  });

  describe('submitEvent 422 callback errors (DTSCCI-5282)', () => {
    const unprocessableEntity = (data: unknown) => ({response: {status: 422, data}});

    it('should throw a CallbackError carrying the callbackErrors when civil-service returns 422 with a body', async () => {
      //Given
      const callbackErrors = ['There is a technical issue causing a delay. You do not need to do anything. Please come back later.'];
      const mockPost = jest.fn().mockRejectedValue(unprocessableEntity({callbackErrors}));
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toBeInstanceOf(CallbackError);
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toMatchObject({
        status: 422,
        callbackErrors,
      });
    });

    it('should throw a CallbackError carrying CCD field validation errors (details.field_errors)', async () => {
      //Given - CCD field-type validation (Category A) uses a CaseValidationException envelope
      const fieldErrors = [{id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'}];
      const data = {
        exception: 'uk.gov.hmcts.ccd.endpoint.exceptions.CaseValidationException',
        message: 'Case data validation failed',
        details: {field_errors: fieldErrors},
      };
      const mockPost = jest.fn().mockRejectedValue(unprocessableEntity(data));
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toBeInstanceOf(CallbackError);
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toMatchObject({
        status: 422,
        callbackErrors: [],
        fieldErrors,
      });
    });

    it('should throw a CallbackError for field_errors that have a message but no id', async () => {
      const data = {
        details: {field_errors: [{message: 'Something is invalid'}]},
      };
      const mockPost = jest.fn().mockRejectedValue(unprocessableEntity(data));
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toBeInstanceOf(CallbackError);
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.toMatchObject({
        status: 422,
        callbackErrors: ['Something is invalid'],
        fieldErrors: [],
      });
    });

    it('should re-throw the original error when 422 has no callbackErrors or field_errors', async () => {
      //Given
      const mockPost = jest.fn().mockRejectedValue(unprocessableEntity({message: 'nothing actionable here'}));
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.not.toBeInstanceOf(CallbackError);
    });

    it('should re-throw the original error for a non-422 status', async () => {
      //Given
      const mockPost = jest.fn().mockRejectedValue({response: {status: 500, data: {callbackErrors: ['ignored']}}});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitDefendantResponseEvent('123', {}, appReq)).rejects.not.toBeInstanceOf(CallbackError);
    });
  });

  describe('getClaimsForDefendant', () => {
    it('should return claims for defendant successfully', async () => {
      //Given
      const data = require('../../../utils/mocks/defendantClaimsMock.json');
      const mockGet = jest.fn().mockResolvedValue({ data: { claims: data, totalPages: 1 } });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const defendantDashboardItems = await civilServiceClient.getClaimsForDefendant(appReq);

      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(defendantDashboardItems.claims.length).toEqual(1);
      expect(defendantDashboardItems.claims[0].defendantName).toEqual(data[0].defendantName);
      expect(defendantDashboardItems.claims[0].claimantName).toEqual(data[0].claimantName);
      expect(defendantDashboardItems.claims[0].claimNumber).toEqual(data[0].claimNumber);
    });

    it('uses the first defendant page when its query parameter is absent', async () => {
      const {client, request, get} = createClientAndRequest();
      request.query = {claimantPage: '7'};
      get.mockResolvedValueOnce({data: {claims: [], totalPages: 1}});

      await client.getClaimsForDefendant(request);

      expect(get).toHaveBeenCalledWith('/cases/defendant/user-1?page=1', client.getConfig(request));
    });

    it.each(missingIdentity)('propagates authentication failures on defendant case searches without a %s', async (missing) => {
      const {client, request, get} = createClientAndRequest(missing);
      const failure = new Error('Unauthorised');
      get.mockRejectedValueOnce(failure);
      await expect(client.getClaimsForDefendant(request)).rejects.toBe(failure);
    });
  });
  describe('calculateExtendedResponseDeadline', () => {
    it('should return calculated deadline date successfully', async () => {
      //Given
      const responseDeadlineDate = new Date(2022, 10, 31);
      const mockPost = jest.fn().mockResolvedValue({data: responseDeadlineDate});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const calculatedDeadlineDate = await civilServiceClient.calculateExtendedResponseDeadline(responseDeadlineDate,5, appReq);

      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_CALCULATE_DEADLINE);
      expect(calculatedDeadlineDate).toEqual(responseDeadlineDate);
    });
    it('should throw error when there is an error with api call', async () => {
      //Given
      const responseDeadlineDate = new Date(2022, 10, 31);
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.calculateExtendedResponseDeadline(responseDeadlineDate, 5, appReq)).rejects.toThrow('error');
    });
  });
  describe('getCourtLocations test', () => {
    it('should return court locations successfully', async () => {
      //Given
      const courtLocations = [new CourtLocation('1', 'location1'), new CourtLocation('2', 'location2')];
      const mockGet = jest.fn().mockResolvedValue({data: courtLocations});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const locations = await civilServiceClient.getCourtLocations(appReq);
      //Then
      expect(locations.length).toBe(2);
      expect(locations[0].label).toBe(courtLocations[0].label);
      expect(locations[0].code).toBe(courtLocations[0].code);
      expect(locations[1].label).toBe(courtLocations[1].label);
      expect(locations[1].code).toBe(courtLocations[1].code);
    });
    it('should return error', async () => {
      //Given
      const mockGet = jest.fn().mockRejectedValueOnce({ status: 404 });

      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.getCourtLocations(appReq)).rejects.toEqual({'status': 404});
    });
  });
  describe('assignDefendantToClaim', ()=> {
    it('should call civil service api to assign a logged in user to a claim successfully', async () => {
      //Given
      const claimId = '1';
      const mockPost = jest.fn().mockResolvedValue({data:{}});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      await civilServiceClient.assignDefendantToClaim(claimId, appReq, '123');
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
    });
    it('should throw error when there is an error calling civil service to assign logged in user to a claim', async () => {
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.assignDefendantToClaim('1', appReq, '123')).rejects.toThrow('error');
    });
  });

  describe('getResponseDeadlineDate', () => {
    it('should return response deadline date successfully', async () => {
      //Given
      const responseDeadlineDate = new Date(2023, 6, 22);
      const mockGet = jest.fn().mockResolvedValue({data: responseDeadlineDate});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const deadlineDate= await civilServiceClient.getAgreedDeadlineResponseDate('1', appReq);
      //Then
      expect(deadlineDate).toStrictEqual(responseDeadlineDate);
    });
    it('should throw error when there is an error calling civil service getting the deadline date', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.getAgreedDeadlineResponseDate('1', appReq)).rejects.toThrow('error');
    });

    it('parses the agreed date and leaves an absent deadline unset', async () => {
      const {client, request, get} = createClientAndRequest();
      get.mockResolvedValueOnce({data: '2025-02-10'}).mockResolvedValueOnce({data: ''});

      await expect(client.getAgreedDeadlineResponseDate('42', request)).resolves.toEqual(new Date('2025-02-10T00:00:00Z'));
      await expect(client.getAgreedDeadlineResponseDate('42', request)).resolves.toBeUndefined();
    });
  });

  describe('getUserCaseRoles', () => {
    beforeEach(() => {
      appReq.locals.claimDetailsRequestCache = undefined;
      appReq.locals.userCaseRolesRequestCache = undefined;
      appReq.session.userCaseRolesCache = undefined;
      isUserCaseRolesSessionCacheEnabledMock.mockResolvedValue(true);
    });

    it('should return User Case Roles successfully', async () => {
      //Given
      const caseRoleExpected = [CaseRole.RESPONDENTSOLICITORTWO];
      const mockGet = jest.fn().mockResolvedValue({data: caseRoleExpected});
      mockedAxios.create.mockReturnValueOnce({get: mockGet, defaults: {
        baseURL: baseUrl,
      }} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const caseRoleResult = await civilServiceClient.getUserCaseRoles('1', appReq);
      //Then
      expect(caseRoleResult).toStrictEqual(caseRoleExpected[0]);
    });

    it('should throw error when there is an error calling civil service getting User roles', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet, defaults: {
        baseURL: baseUrl,
      }} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.getUserCaseRoles('1', appReq)).rejects.toThrow('error');
      expect(appReq.session.userCaseRolesCache).toBeUndefined();
    });

    it('should reuse cached user case roles promise for repeated calls in the same request', async () => {
      const caseRoleExpected = [CaseRole.CLAIMANT];
      const mockGet = jest.fn().mockResolvedValue({data: caseRoleExpected});
      mockedAxios.create.mockReturnValueOnce({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.userCaseRolesRequestCache = undefined;

      await civilServiceClient.getUserCaseRoles('1', appReq);
      await civilServiceClient.getUserCaseRoles('1', appReq);

      expect(mockGet).toHaveBeenCalledTimes(1);
    });

    it('should reuse session-scoped user case roles across requests', async () => {
      const caseRoleExpected = [CaseRole.CLAIMANT];
      const mockGet = jest.fn().mockResolvedValue({data: caseRoleExpected});
      mockedAxios.create.mockReturnValue({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      await civilServiceClient.getUserCaseRoles('1', appReq);
      appReq.locals.userCaseRolesRequestCache = undefined;
      await civilServiceClient.getUserCaseRoles('1', appReq);

      expect(mockGet).toHaveBeenCalledTimes(1);
    });

    it('should not cache civil-service errors in the session cache', async () => {
      const mockGet = jest.fn()
        .mockRejectedValueOnce(new Error('error'))
        .mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});
      mockedAxios.create.mockReturnValue({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      await expect(civilServiceClient.getUserCaseRoles('1', appReq)).rejects.toThrow('error');
      appReq.locals.userCaseRolesRequestCache = undefined;
      const role = await civilServiceClient.getUserCaseRoles('1', appReq);

      expect(role).toBe(CaseRole.CLAIMANT);
      expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it('retries a failed role lookup without resetting request locals', async () => {
      const {client, request, get} = createClientAndRequest();
      isUserCaseRolesSessionCacheEnabledMock.mockResolvedValue(false);
      const failure = new Error('Role unavailable');
      get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});

      await expect(client.getUserCaseRoles('42', request)).rejects.toBe(failure);
      await expect(client.getUserCaseRoles('42', request)).resolves.toBe(CaseRole.CLAIMANT);
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('should call civil service on every request when the session cache kill-switch is off', async () => {
      isUserCaseRolesSessionCacheEnabledMock.mockResolvedValue(false);
      const mockGet = jest.fn().mockResolvedValue({data: [CaseRole.CLAIMANT]});
      mockedAxios.create.mockReturnValue({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      await civilServiceClient.getUserCaseRoles('1', appReq);
      appReq.locals.userCaseRolesRequestCache = undefined;
      await civilServiceClient.getUserCaseRoles('1', appReq);

      expect(mockGet).toHaveBeenCalledTimes(2);
      expect(appReq.session.userCaseRolesCache).toBeUndefined();
    });
  });
  describe('retrieveClaimDetails', () => {
    it('should retrieve claim details and sync case reference in session', async () => {
      //Given
      const mockResponse: CivilClaimResponse = {
        id: '123',
        case_data: ccdClaim,
        last_modified: new Date(),
        state: CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT,
      };
      const mockGet = jest
        .fn()
        .mockResolvedValueOnce({data: mockResponse})
        .mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});
      mockedAxios.create.mockReturnValueOnce({get: mockGet, defaults: {baseURL: baseUrl}} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.retrieveClaimDetails('123', appReq);

      //Then
      expect(claim.id).toEqual('123');
      expect(appReq.session.caseReference).toEqual('123');
      expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it('should throw when claim details response has no data', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: undefined});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.claimDetailsRequestCache = undefined;

      //Then
      await expect(civilServiceClient.retrieveClaimDetails('123', appReq)).rejects.toThrow('Claim details not available!');
    });

    describe('case reference synchronisation', () => {
      let syncCaseReferenceCookie: jest.SpyInstance;

      beforeEach(() => {
        syncCaseReferenceCookie = jest.spyOn(caseReferenceCookie, 'syncCaseReferenceCookie');
      });

      afterEach(() => {
        syncCaseReferenceCookie.mockRestore();
      });

      it('shares pending claim lookups and allows a retry in the same request after rejection', async () => {
        const {client, request, get} = createClientAndRequest();
        const failure = new Error('Claim unavailable');
        get.mockRejectedValueOnce(failure).mockResolvedValueOnce({data: {case_data: {...civilClaim.case_data}, id: '42'}});
        jest.spyOn(client, 'getUserCaseRoles').mockResolvedValue(CaseRole.CLAIMANT);

        const first = client.retrieveClaimDetails('42', request);
        const second = client.retrieveClaimDetails('42', request);
        expect(get).toHaveBeenCalledTimes(1);
        await Promise.all([expect(first).rejects.toBe(failure), expect(second).rejects.toBe(failure)]);

        await expect(client.retrieveClaimDetails('42', request)).resolves.toMatchObject({id: '42'});
        expect(get).toHaveBeenCalledTimes(2);
        expect(request.session.caseReference).toBe('42');
        expect(syncCaseReferenceCookie).toHaveBeenCalledTimes(1);
        expect(syncCaseReferenceCookie).toHaveBeenCalledWith(request);
      });

      it('keeps the current case reference when the claim response has no ID', async () => {
        const {client, request, get} = createClientAndRequest();
        request.session.caseReference = 'previous';
        get.mockResolvedValueOnce({data: {case_data: {...civilClaim.case_data}}});
        jest.spyOn(client, 'getUserCaseRoles').mockResolvedValue(CaseRole.CLAIMANT);

        const claim = await client.retrieveClaimDetails('42', request);

        expect(claim.id).toBeUndefined();
        expect(request.session.caseReference).toBe('previous');
        expect(syncCaseReferenceCookie).not.toHaveBeenCalled();
      });

      it.each(missingIdentity)('checks case reference synchronisation without a %s', async (missing) => {
        const {client, request, get} = createClientAndRequest(missing);
        get.mockResolvedValueOnce({data: {id: '42', case_data: {...civilClaim.case_data}}})
          .mockResolvedValueOnce({data: [CaseRole.CLAIMANT]});

        const claim = await client.retrieveClaimDetails('42', request);

        expect(claim.id).toBe('42');
        expect(claim.caseRole).toBe(CaseRole.CLAIMANT);
        expect(syncCaseReferenceCookie).toHaveBeenCalledTimes(missing === 'session' ? 0 : 1);
      });
    });
  });
  describe('submitDefendantResponseEvent', () => {
    const date = new Date();
    const data = new Claim();
    data.issueDate = date;
    data.respondent1ResponseDeadline = date;
    const claimUpdate:ClaimUpdate =  {issueDate: date, respondent1ResponseDeadline: date};
    const ccdGApp:CCDGeneralApplication =  {generalAppInformOtherParty: undefined, generalAppAskForCosts: undefined
      , generalAppType: undefined, generalAppRespondentAgreement: undefined, generalAppDetailsOfOrder: undefined
      , generalAppReasonsOfOrder: undefined, generalAppHearingDetails: undefined, generalAppStatementOfTruth: undefined
      , generalAppEvidenceDocument: undefined};

    const mockResponse = new CivilClaimResponse();
    mockResponse.id = '1';
    mockResponse.case_data = {
      respondent1ResponseDeadline : date,
      issueDate: date,
    };
    mockResponse.state = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
    it('should submit defendant response successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitClaimAfterPayment('123', data, appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });
    it('should submit submitDraftClaim successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      const submissionId = 'user-1:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee:2026-10-12T10:00:00Z';
      //When
      const claim = await civilServiceClient.submitDraftClaim(claimUpdate, appReq, submissionId);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', 'draft'));
      expect(mockPost.mock.calls[0][1]).toEqual(expect.objectContaining({
        submissionId,
      }));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });

    it.each(missingIdentity)('rejects event submission before calling civil-service without a %s', async (missing) => {
      const {client, request, post} = createClientAndRequest(missing);
      await expect(client.submitDraftClaim({}, request)).rejects.toThrow('User id is undefined');
      expect(post).not.toHaveBeenCalled();
    });

    it('should submit submitClaimSettled successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitClaimSettled('123',claimUpdate, appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });
    it('should submit submitCreateServiceRequestEvent successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitCreateServiceRequestEvent('123', appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });
    it('should submit submitJudgmentPaidInFull successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitJudgmentPaidInFull('123', claimUpdate,appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });
    it('should submit submitInitiateGeneralApplicationEvent successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitInitiateGeneralApplicationEvent('123', ccdGApp,appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });

    it('should log sanitised civil-service 422 submit errors without raw request data', async () => {
      //Given
      const responseBody = {
        exception: 'CaseValidationException',
        error: 'Unprocessable Entity',
        message: 'Case data validation failed',
        errors: [
          'generalApplications.0.generalAppType.types',
          'another validation error',
          'third validation error',
          'fourth validation error',
          'fifth validation error',
          'sixth validation error',
          {caseDataUpdate: {generalAppType: {types: ['OTHER_OPTION']}}},
        ],
        caseDataUpdate: {generalAppType: {types: ['OTHER_OPTION']}},
        config: {data: '{"caseDataUpdate":{"generalAppType":{"types":["OTHER_OPTION"]}}}'},
        request: {body: 'raw request body'},
      };
      const apiError = Object.assign(new Error('Request failed with status code 422'), {
        response: {
          status: 422,
          data: responseBody,
        },
        config: {data: 'raw axios config data'},
      });
      const mockPost = jest.fn().mockRejectedValue(apiError);
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      const {Logger} = require('@hmcts/nodejs-logging');
      const logger = Logger.getLogger('civilServiceClient');
      const loggerSpy = jest.spyOn(logger, 'error').mockImplementation();

      try {
        //When
        await expect(civilServiceClient.submitInitiateGeneralApplicationEvent('123', ccdGApp, appReq))
          .rejects.toBe(apiError);

        //Then
        expect(loggerSpy).toHaveBeenCalledWith(
          expect.stringContaining('Submit event failed (event=INITIATE_GENERAL_APPLICATION, claimId=123, status=422)'),
          {
            body: {
              exception: 'CaseValidationException',
              error: 'Unprocessable Entity',
              message: 'Case data validation failed',
              validationErrors: [
                'generalApplications.0.generalAppType.types',
                'another validation error',
                'third validation error',
                'fourth validation error',
                'fifth validation error',
              ],
              validationErrorCount: 7,
            },
          },
        );
        expect(loggerSpy.mock.calls[0][0]).toContain(apiError.stack);
        const loggedMetadata = loggerSpy.mock.calls[0][1] as { body: Record<string, unknown> };
        expect(loggedMetadata.body).not.toHaveProperty('caseDataUpdate');
        expect(loggedMetadata.body).not.toHaveProperty('config');
        expect(loggedMetadata.body).not.toHaveProperty('request');
      } finally {
        loggerSpy.mockRestore();
      }
    });

    it('should submit submitInitiateGeneralApplicationForCOSCEvent successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitInitiateGeneralApplicationEventForCosc('123', ccdGApp,appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.issueDate).toEqual(date);
      expect(claim.respondent1ResponseDeadline).toEqual(date);
    });

    it('should submit claimant response successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitClaimantResponseEvent('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
    });

    it('should submit agreed response extension date successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitAgreedResponseExtensionDateEvent('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it('should submit claimant response default judgment successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitClaimantResponseDJEvent('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it('should submit request judgment admission successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitClaimantResponseForRequestJudgementAdmission('123', {}, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it('should submit defendant sign settlement agreement successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitDefendantSignSettlementAgreementEvent('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it('should submit request for reconsideration successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitRequestForReconsideration('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it('should submit query management raise query successfully', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.submitQueryManagementRaiseQuery('123', claimUpdate, appReq);

      //Then
      expect(claim.issueDate).toEqual(date);
    });

    it.each([
      {method: 'submitCancelUnissuedClaim', event: CaseEvent.CANCEL_UNISSUED_CLAIM},
      {method: 'submitEnterBreathingSpace', event: CaseEvent.ENTER_BREATHING_SPACE_SPEC},
      {method: 'submitLiftBreathingSpace', event: CaseEvent.LIFT_BREATHING_SPACE_SPEC},
    ] as const)('$method submits $event with the original case update', async ({method, event}) => {
      const {client, request} = createClientAndRequest();
      const claim = new Claim();
      const update = {issueDate: new Date('2025-02-10')};
      const submit = jest.spyOn(client, 'submitEvent').mockResolvedValue(claim);

      await expect(client[method]('42', update, request)).resolves.toBe(claim);
      expect(submit).toHaveBeenCalledWith(event, '42', update, request);
    });

    it('should throw error when there is an error with api', async () => {
      //Given
      const date = new Date();
      const data = new Claim();
      data.issueDate = date;
      data.respondent1ResponseDeadline = date;

      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitClaimAfterPayment('123', data, appReq)).rejects.toThrow('error');
    });
  });

  describe('submitDefendantTrialArrangements', () => {
    it('should submit defendant trial arrangement successfully', async () => {
      //Given
      const mockResponse = new CivilClaimResponse();
      mockResponse.id = '1';
      mockResponse.case_data = ccdClaimTrialArrangements;

      const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      const claim = await civilServiceClient.submitTrialArrangement('123', {}, appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', '1')
        .replace(':caseId', '123'));
      expect(claim.caseProgression.defendantTrialArrangements.isCaseReady).toEqual('yes');
      expect(claim.caseProgression.defendantTrialArrangements.otherTrialInformation).toEqual('Other comments');
      expect(claim.caseProgression.defendantTrialArrangements.hasAnythingChanged.textArea).toEqual('revised');
      expect(claim.caseProgression.defendantTrialArrangements.hasAnythingChanged.option).toEqual('yes');

    });

    describe('get court decision event', () => {
      it('should get court decision', async () => {
        //Given
        const mockResponse= RepaymentDecisionType.IN_FAVOUR_OF_CLAIMANT;

        const mockClaimantIntention: CCDClaimantProposedPlan = {
          repaymentPlanLRspec: undefined,
          proposedRepaymentType: CCDPaymentOption.IMMEDIATELY,
          repaymentByDate: undefined,
        };

        const mockPost = jest.fn().mockResolvedValue({data: mockResponse});
        mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
        const civilServiceClient = new CivilServiceClient(baseUrl);

        //When
        const courtDecision: RepaymentDecisionType = await civilServiceClient.getCalculatedDecisionOnClaimantProposedRepaymentPlan('111', appReq, mockClaimantIntention);

        //Then
        expect(mockedAxios.create).toHaveBeenCalledWith({
          baseURL: baseUrl,
        });
        expect(courtDecision).toEqual(RepaymentDecisionType.IN_FAVOUR_OF_CLAIMANT);

      });
      it('should throw error when there is an error with api', async () => {
        //Given
        const mockClaimantIntention: CCDClaimantProposedPlan = {
          repaymentPlanLRspec: undefined,
          proposedRepaymentType: CCDPaymentOption.IMMEDIATELY,
          repaymentByDate: undefined,
        };

        const mockPost = jest.fn().mockImplementation(() => {
          throw new Error('error');
        });
        mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
        const civilServiceClient = new CivilServiceClient(baseUrl);
        //Then
        await expect(civilServiceClient.getCalculatedDecisionOnClaimantProposedRepaymentPlan('111', appReq, mockClaimantIntention)).rejects.toThrow('error');
      });
    });

    it('should throw error when there is an error with api', async () => {
      //Given
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.submitTrialArrangement('123', {}, appReq)).rejects.toThrow('error');
    });
  });
  describe('getClaimFeeData', () => {
    const mockData = {
      calculatedAmountInPence: '123',
      code: 'code',
      version: 1,
    };

    it('should get claim fee data', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockData});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //When
      const feeResponse: ClaimFeeData = await civilServiceClient.getClaimFeeData(100, appReq);

      //Then
      expect(feeResponse).toEqual({...mockData, calculatedAmountInPence: 123});
    });

    it('should get claim fee amount', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockData});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //When
      const feeAmount: number = await civilServiceClient.getClaimAmountFee(100, appReq);

      //Then
      expect(feeAmount).toEqual(Number(mockData.calculatedAmountInPence) / 100);
    });

    it('preserves the fee code and version when the amount is absent', async () => {
      const {client, request, get} = createClientAndRequest();
      get.mockResolvedValueOnce({data: {code: 'FEE0440', version: 1}});
      await expect(client.getClaimFeeData(150, request)).resolves.toStrictEqual({
        code: 'FEE0440', version: 1, calculatedAmountInPence: undefined,
      });
    });

    it('does not treat a missing fee quote as a zero fee', async () => {
      const {client, request} = createClientAndRequest();
      jest.spyOn(client, 'getClaimFeeData').mockResolvedValue(undefined);
      await expect(client.getClaimAmountFee(150, request)).resolves.toBeNaN();
    });

    describe('getAirlines', () => {
      const mockData = [
        {airline: 'airline 1', epimsID: '1'},
        {airline: 'airline 2', epimsID: '2'},
      ];
      it('should get airline list', async () => {
        //Given
        const mockGet = jest.fn().mockResolvedValue({data: mockData});
        mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
        const civilServiceClient = new CivilServiceClient(baseUrl, true);
        //When
        const airlines = await civilServiceClient.getAirlines(appReq);
        //Then
        expect(airlines).toEqual(mockData);
      });
      it('should throw error when there is an error with api', async () => {
        //Given
        const mockGet = jest.fn().mockImplementation(() => {
          throw new Error('error');
        });
        mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
        const civilServiceClient = new CivilServiceClient(baseUrl);
        //Then
        await expect(civilServiceClient.getAirlines(appReq)).rejects.toThrow('error');
      });
    });
    it('should throw error on get claim fee data', async () => {
      //Given
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);

      //Then
      await expect(civilServiceClient.getClaimAmountFee(100, appReq)).rejects.toThrow('error');
    });
  });
  describe('getGeneralApplicationFeeData', () => {
    const mockData = {
      calculatedAmountInPence: 123,
      code: 'code',
      version: 1,
    };

    it('should get ga app fee amount', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({ data: mockData });
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //When
      const feeAmount = await civilServiceClient.getGeneralApplicationFee({ applicationTypes: [ApplicationTypeOption.STRIKE_OUT], withConsent: false, withNotice: true, hearingDate: null }, appReq);
      //Then
      expect(feeAmount).toEqual(mockData);
    });

    it('should throw error on get ga app fee data', async () => {
      //Given
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({ post: mockGet } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.getGeneralApplicationFee({ applicationTypes: undefined, withConsent: undefined, withNotice: true, hearingDate: null }, appReq)).rejects.toThrow('error');
    });
  });
  describe('verifyOcmcPin', () => {

    it('should get redirectUrl for OCMC claimSummary', async () => {
      const mockResponse: AxiosResponse = {
        config: undefined, headers: undefined, statusText: 'OK',
        status: 200,
        data: 'https://redirectUrl',
      };
      //Given
      const mockPost = jest.fn().mockResolvedValue(mockResponse);
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const redirectUrl: string = await civilServiceClient.verifyOcmcPin('100010000', '604JE498');

      //Then
      expect(redirectUrl).toEqual('https://redirectUrl');
    });
    it('should get null for undefined data', async () => {
      const mockResponse: AxiosResponse = {
        config: undefined, headers: undefined, statusText: 'OK',
        status: 200,
        data: undefined,
      };
      //Given
      const mockPost = jest.fn().mockResolvedValue(mockResponse);
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const redirectUrl: string = await civilServiceClient.verifyOcmcPin('100010000', '604JE498');

      //Then
      expect(redirectUrl).toEqual(null);
    });
    it('should get new Claim for undefined data', async () => {
      const mockResponse: AxiosResponse = {
        config: undefined, headers: undefined, statusText: 'OK',
        status: 200,
        data: undefined,
      };
      //Given
      const mockPost = jest.fn().mockResolvedValue(mockResponse);
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.verifyPin(appReq, '604JE498','100010000');

      //Then
      expect(claim).toEqual(new Claim());
    });

    it('should get claim when verify pin returns case details', async () => {
      const mockResponse: AxiosResponse = {
        config: undefined, headers: undefined, statusText: 'OK',
        status: 200,
        data: {
          id: '1',
          case_data: ccdClaim,
          state: CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT,
        },
      };
      //Given
      const mockPost = jest.fn().mockResolvedValue(mockResponse);
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const claim = await civilServiceClient.verifyPin(appReq, '604JE498','100010000');

      //Then
      expect(claim.id).toEqual('1');
    });

    it('logs an invalid PIN as a warning and propagates the original failure', async () => {
      const {client, request, post} = createClientAndRequest();
      const logger = require('@hmcts/nodejs-logging').Logger.getLogger('civilServiceClient');
      const warn = jest.spyOn(logger, 'warn').mockImplementation();
      const failure = Object.assign(new Error('Invalid PIN'), {response: {status: 400}});
      post.mockRejectedValueOnce(failure);

      try {
        await expect(client.verifyPin(request, '1234', '42')).rejects.toBe(failure);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('Pin verification failed for case reference 42'));
      } finally {
        warn.mockRestore();
      }
    });

    it('should throw error when verify pin fails', async () => {
      //Given
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //Then
      await expect(civilServiceClient.verifyPin(appReq, '604JE498','100010000')).rejects.toThrow('error');
    });
  });
  describe('calculateClaimInterest', () => {
    it('should get calculate claim interest', async () => {
      //Given
      const mockData = 0.02;
      const mockPost = jest.fn().mockResolvedValue({ data: mockData });
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //When
      const interest = await civilServiceClient.calculateClaimInterest({});
      //Then
      expect(interest).toEqual(mockData);
    });

    it('should throw error on calculate claim interest', async () => {
      //Given
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({ post: mockGet } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.calculateClaimInterest({})).rejects.toThrow('error');
    });

    it('should reuse cached interest promise for repeated calls with the same payload in the same request', async () => {
      //Given
      const mockData = 0.02;
      const mockPost = jest.fn().mockResolvedValue({ data: mockData });
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.calculateInterestRequestCache = undefined;

      //When
      await civilServiceClient.calculateClaimInterest({}, appReq);
      await civilServiceClient.calculateClaimInterest({}, appReq);

      //Then - only one HTTP call despite two invocations
      expect(mockPost).toHaveBeenCalledTimes(1);
    });

    it('should make separate HTTP calls for different payloads in the same request', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({ data: 0.02 });
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.calculateInterestRequestCache = undefined;

      //When
      await civilServiceClient.calculateClaimInterest({ totalClaimAmount: 100 } as unknown as ClaimUpdate, appReq);
      await civilServiceClient.calculateClaimInterest({ totalClaimAmount: 200 } as unknown as ClaimUpdate, appReq);

      //Then - two different payloads = two HTTP calls
      expect(mockPost).toHaveBeenCalledTimes(2);
    });

    it('should evict cache entry and rethrow on error', async () => {
      //Given
      const mockPost = jest.fn().mockRejectedValue(new Error('network error'));
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      appReq.locals.calculateInterestRequestCache = undefined;

      //Then
      await expect(civilServiceClient.calculateClaimInterest({}, appReq)).rejects.toThrow('network error');
      expect(appReq.locals.calculateInterestRequestCache?.has(JSON.stringify({}))).toBe(false);
    });
  });

  describe('calculateClaimTotalAmount', () => {
    it('should get calculate claim total', async () => {
      //Given
      const mockData = 100;
      const mockPost = jest.fn().mockResolvedValue({ data: mockData });
      mockedAxios.create.mockReturnValueOnce({ post: mockPost } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //When
      const claimTotal = await civilServiceClient.calculateClaimTotalAmount({});
      //Then
      expect(claimTotal).toEqual(mockData);
    });

    it('should throw error on calculate claim total', async () => {
      //Given
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({ post: mockGet } as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl, true);
      //Then
      await expect(civilServiceClient.calculateClaimTotalAmount({})).rejects.toThrow('error');
    });
  });

  describe('getFeePaymentRedirectInformation', () => {
    const claimId = '1';
    it('should get payment redirect information', async () => {
      const mockHearingFeePaymentRedirectInfo = {
        status: 'initiated',
        nextUrl: 'https://card.payments.service.gov.uk/secure/7b0716b2-40c4-413e-b62e-72c599c91960',
      };
      //Given
      const mockPost = jest.fn().mockResolvedValue({data: mockHearingFeePaymentRedirectInfo});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const paymentInformationResponse: PaymentInformation = await civilServiceClient.getFeePaymentRedirectInformation(claimId, FeeType.HEARING, appReq);

      //Then
      expect(paymentInformationResponse).toEqual(mockHearingFeePaymentRedirectInfo);
    });

    it('should throw error on get hearing fee redirect information', async () => {
      //Given
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //Then
      await expect(civilServiceClient.getFeePaymentRedirectInformation(claimId,  FeeType.HEARING , appReq)).rejects.toThrow('error');
    });
  });

  describe('getFeePaymentStatus', () => {
    const mockHearingFeePaymentRedirectInfo = {
      status: 'Success',
      nextUrl: 'https://card.payments.service.gov.uk/secure/7b0716b2-40c4-413e-b62e-72c599c91960',
      externalReference: 'lbh2ogknloh9p3b4lchngdfg63',
      paymentReference: 'RC-1701-0909-0602-0418',
    };
    it('should get payment status info', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockHearingFeePaymentRedirectInfo});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const paymentInformationResponse: PaymentInformation = await civilServiceClient.getFeePaymentStatus('1', mockHearingFeePaymentRedirectInfo.paymentReference, FeeType.HEARING, appReq);

      //Then
      expect(paymentInformationResponse).toEqual(mockHearingFeePaymentRedirectInfo);
    });

    it('should throw error on get hearing fee redirect information', async () => {
      //Given
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //Then
      await expect(civilServiceClient.getFeePaymentStatus('1', mockHearingFeePaymentRedirectInfo.paymentReference,  FeeType.HEARING , appReq)).rejects.toThrow('error');
    });

    it.each([undefined, null, '', 'undefined', 'null', ' UNDEFINED '])(
      'should not call civil-service when paymentReference is %p',
      async (paymentReference) => {
        const mockGet = jest.fn();
        mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
        const civilServiceClient = new CivilServiceClient(baseUrl);

        await expect(civilServiceClient.getFeePaymentStatus('1', paymentReference as string, FeeType.HEARING, appReq))
          .rejects.toThrow(MissingPaymentReferenceError);
        expect(mockGet).not.toHaveBeenCalled();
      },
    );
  });

  describe('getDashboard', () => {
    const mockNotificationInfo = [
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
        'titleEn': 'title_en',
        'titleCy': 'title_cy',
        'descriptionEn': 'description_en',
        'descriptionCy': 'description_cy',
        'notificationAction': undefined,
        'timeToLive': undefined,
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'undefined',
        'notificationAction': {
          'id': 1,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Click',
        'notificationAction': {
          'id': 2,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Session',
        'notificationAction': {
          'id': 3,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Session',
        'notificationAction': {
          'id': 4,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(200000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Session',
        'notificationAction': {
          'id': 5,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User 2',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
    ];
    const mockNotificationInfoExpected = [
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
        'titleEn': 'title_en',
        'titleCy': 'title_cy',
        'descriptionEn': 'description_en',
        'descriptionCy': 'description_cy',
        'notificationAction': undefined,
        'timeToLive': undefined,
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'undefined',
        'notificationAction': {
          'id': 1,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Session',
        'notificationAction': {
          'id': 4,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(200000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'Session',
        'notificationAction': {
          'id': 5,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User 2',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
    ];
    const mockGaNotificationInfo = {
      '123': [
        {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
          'titleEn': 'title_en',
          'titleCy': 'title_cy',
          'descriptionEn': 'description_en',
          'descriptionCy': 'description_cy',
          'notificationAction': undefined,
          'timeToLive': undefined,
          'createdAt': 'createdAt',
          'deadline': 'deadline',
        },
        {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
          'titleEn': 'title_en_2',
          'titleCy': 'title_cy_2',
          'descriptionEn': 'description_en_2',
          'descriptionCy': 'description_cy_2',
          'timeToLive': 'undefined',
          'notificationAction': {
            'id': 1,
            'reference': '123456',
            'actionPerformed': 'Click',
            'createdBy': 'Test User',
            'createdAt': new Date(100000),
          },
          'createdAt': 'createdAt',
          'deadline': 'deadline',
        },
      ],
      '456': [
        {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
          'titleEn': 'title_en_2',
          'titleCy': 'title_cy_2',
          'descriptionEn': 'description_en_2',
          'descriptionCy': 'description_cy_2',
          'timeToLive': 'Click',
          'notificationAction': {
            'id': 2,
            'reference': '123456',
            'actionPerformed': 'Click',
            'createdBy': 'Test User',
            'createdAt': new Date(100000),
          },
          'createdAt': 'createdAt',
          'deadline': 'deadline',
        },
        {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
          'titleEn': 'title_en_2',
          'titleCy': 'title_cy_2',
          'descriptionEn': 'description_en_2',
          'descriptionCy': 'description_cy_2',
          'timeToLive': 'Session',
          'notificationAction': {
            'id': 3,
            'reference': '123456',
            'actionPerformed': 'Click',
            'createdBy': 'Test User',
            'createdAt': new Date(100000),
          },
          'createdAt': 'createdAt',
          'deadline': 'deadline',
        },
      ],
    };
    const mockGa1NotificationInfoExpected = [
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
        'titleEn': 'title_en',
        'titleCy': 'title_cy',
        'descriptionEn': 'description_en',
        'descriptionCy': 'description_cy',
        'notificationAction': undefined,
        'timeToLive': undefined,
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'titleEn': 'title_en_2',
        'titleCy': 'title_cy_2',
        'descriptionEn': 'description_en_2',
        'descriptionCy': 'description_cy_2',
        'timeToLive': 'undefined',
        'notificationAction': {
          'id': 1,
          'reference': '123456',
          'actionPerformed': 'Click',
          'createdBy': 'Test User',
          'createdAt': new Date(100000),
        },
        'createdAt': 'createdAt',
        'deadline': 'deadline',
      },
    ];

    const mockExpectedDashboardInfo=
      [{
        'categoryEn': 'Hearing',
        'categoryCy': 'Hearing Welsh',
        tasks: [{
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
          'statusCy': 'Action needed in Welsh',
          'statusEn': 'Action needed',
          'statusColour' : 'govuk-tag--red',
          'taskNameEn': 'task_name_en',
          'hintTextEn': 'hint_text_en',
          'taskNameCy': 'task_name_cy',
          'hintTextCy': 'hint_text_cy',
        }, {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
          'statusCy': 'Action needed in Welsh',
          'statusEn': 'Action needed',
          'statusColour' : 'govuk-tag--red',
          'taskNameEn': 'task_name_en',
          'hintTextEn': 'hint_text_en',
          'taskNameCy': 'task_name_cy',
          'hintTextCy': 'hint_text_cy',
        }],
      },{
        'categoryEn': 'Claim',
        'categoryCy': 'Claim Welsh',
        tasks:[{
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e7',
          'statusCy': 'Action needed in Welsh',
          'statusEn': 'Action needed',
          'statusColour' : 'govuk-tag--red',
          'taskNameEn': 'task_name_en2',
          'hintTextEn': 'hint_text_en2',
          'taskNameCy': 'task_name_cy2',
          'hintTextCy': 'hint_text_cy2',
        },
        {
          'id': '8c2712da-47ce-4050-bbee-650134a7b9e8',
          'statusCy': 'Action needed in Welsh',
          'statusEn': 'Action needed',
          'statusColour' : 'govuk-tag--red',
          'taskNameEn': 'task_name_en2',
          'hintTextEn': 'hint_text_en2',
          'taskNameCy': 'task_name_cy2',
          'hintTextCy': 'hint_text_cy2',
        }],
      }];
    const mockDashboardInfo =[
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e5',
        'reference': '123',
        'currentStatusEn': 'Action needed',
        'currentStatusCy': 'Action needed in Welsh',
        'taskNameEn': 'task_name_en',
        'hintTextEn': 'hint_text_en',
        'taskNameCy': 'task_name_cy',
        'hintTextCy': 'hint_text_cy',
        'updatedBy': 'Test',
        'categoryEn': 'Hearing',
        'categoryCy': 'Hearing Welsh',
        'role': 'claimant',
        'taskOrder': 10,
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e6',
        'reference': '123',
        'currentStatusEn': 'Action needed',
        'currentStatusCy': 'Action needed in Welsh',
        'taskNameEn': 'task_name_en',
        'hintTextEn': 'hint_text_en',
        'taskNameCy': 'task_name_cy',
        'hintTextCy': 'hint_text_cy',
        'updatedBy': 'Test',
        'categoryEn': 'Hearing',
        'categoryCy': 'Hearing Welsh',
        'role': 'claimant',
        'taskOrder': 10,
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e7',
        'reference': '123',
        'currentStatusEn': 'Action needed',
        'currentStatusCy': 'Action needed in Welsh',
        'taskNameEn': 'task_name_en2',
        'hintTextEn': 'hint_text_en2',
        'taskNameCy': 'task_name_cy2',
        'hintTextCy': 'hint_text_cy2',
        'updatedBy': 'Test2',
        'categoryEn': 'Claim',
        'categoryCy': 'Claim Welsh',
        'role': 'claimant',
        'taskOrder': 10,
      },
      {
        'id': '8c2712da-47ce-4050-bbee-650134a7b9e8',
        'reference': '123',
        'currentStatusEn': 'Action needed',
        'currentStatusCy': 'Action needed in Welsh',
        'taskNameEn': 'task_name_en2',
        'hintTextEn': 'hint_text_en2',
        'taskNameCy': 'task_name_cy2',
        'hintTextCy': 'hint_text_cy2',
        'updatedBy': 'Test2',
        'categoryEn': 'Claim',
        'categoryCy': 'Claim Welsh',
        'role': 'claimant',
        'taskOrder': 10,
      },
    ];
    it('should get notification List', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockNotificationInfo});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const notificationResponse = await civilServiceClient.retrieveNotification('123','claimant', appReq);

      //Then
      expect(notificationResponse.items).toEqual(mockNotificationInfoExpected);
    });

    it('retains notifications clicked by someone else when session user details are missing', async () => {
      const {client, request, get} = createClientAndRequest('user');
      get.mockResolvedValueOnce({data: [{
        id: 'notice', timeToLive: 'Click', notificationAction: {createdBy: 'Jo Jones', actionPerformed: 'Click'},
      }]});

      const notifications = await client.retrieveNotification('42', 'claimant', request);

      expect(notifications.items).toMatchObject([{id: 'notice'}]);
    });

    it('should get ga notification Map', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockGaNotificationInfo});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const notificationResponse = await civilServiceClient.retrieveGaNotification(['123', '456'],'claimant', appReq);

      //Then
      expect(notificationResponse.get('123').items).toEqual(mockGa1NotificationInfoExpected);
      expect(notificationResponse.get('456').items).toEqual([]);
    });

    it('should get dashboard Task List', async () => {
      //Given
      const mockGet = jest.fn().mockResolvedValue({data: mockDashboardInfo});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      const taskListResponse = await civilServiceClient.retrieveDashboard('123','claimant' , appReq);

      //Then
      expect(taskListResponse.items).toEqual(mockExpectedDashboardInfo);
    });
    it('should update dashboard Task List', async () => {
      //Given
      const mockPut = jest.fn().mockResolvedValue({data:{}});
      mockedAxios.create.mockReturnValueOnce({put: mockPut} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      //When
      await civilServiceClient.updateTaskStatus('123', appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPut.mock.calls[0][0]).toEqual(CIVIL_SERVICE_UPDATE_TASK_STATUS_URL.replace(':taskItemId', '123'));
    });
  });

  describe('postScenario', () => {

    it('should call civil service api to start scenario for dashboard', async () => {
      //Given
      const mockPost = jest.fn().mockResolvedValue({data:{}});
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      await civilServiceClient.createDashboard(appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPost.mock.calls[0][0]).toEqual(CIVIL_SERVICE_CREATE_SCENARIO_DASHBOARD_URL
        .replace(':scenarioRef', 'Scenario.AAA6.ClaimIssue.ClaimSubmit.Required')
        .replace(':redisKey', '1'));
    });

    it('should throw error when there is an error calling civil service to start scenario for dashboard', async () => {
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.createDashboard(appReq)).rejects.toThrow('error');
    });

    it.each(missingIdentity)('propagates authentication failures when creating a dashboard without a %s', async (missing) => {
      const {client, request, post} = createClientAndRequest(missing);
      const failure = new Error('Unauthorised');
      post.mockRejectedValueOnce(failure);
      await expect(client.createDashboard(request)).rejects.toBe(failure);
    });
  });

  describe('putScenario', () => {

    it('should call dashboard-notifications endpoint for recording notification', async () => {
      //Given
      const mockPut = jest.fn().mockResolvedValue({data:{}});
      mockedAxios.create.mockReturnValueOnce({put: mockPut} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //When
      await civilServiceClient.recordClick('123', appReq);
      //Then
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
      });
      expect(mockPut.mock.calls[0][0]).toEqual(CIVIL_SERVICE_RECORD_NOTIFICATION_CLICK_URL.replace(':notificationId', '123'));
    });

    it('should throw error when there is an error calling civil service to record click', async () => {
      const mockPut = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({put: mockPut} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.recordClick('123', appReq)).rejects.toThrow('error');
    });
  });

  describe('Throw errors', ()=> {
    it('should return false when isDefendantLinked response has no data', async () => {
      const mockGet = jest.fn().mockResolvedValue({data: undefined});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      const result = await civilServiceClient.isDefendantLinked('123');

      expect(result).toBe(false);
    });
    it('should return true when isDefendantLinked response has data', async () => {
      const mockGet = jest.fn().mockResolvedValue({data: true});
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      const result = await civilServiceClient.isDefendantLinked('123');

      expect(result).toBe(true);
    });
    it('should throw error isDefendantLinked', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.isDefendantLinked('123')).rejects.toThrow('error');
    });
    it('should return false for 404 error in isDefendantLinked', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        const error: any = new Error('Not Found');
        error.response = { status: 404 };
        throw error;
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      const result = await civilServiceClient.isDefendantLinked('123');
      expect(result).toBe(false);
    });
    it('should throw error getFeeRanges ', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.getFeeRanges(appReq)).rejects.toThrow('error');
    });
    it('should throw error getHearingAmount ', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.getHearingAmount(123,appReq)).rejects.toThrow('error');
    });
    it('should throw error getClaimsForClaimant ', async () => {
      const mockGet = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({get: mockGet} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.getClaimsForClaimant(appReq)).rejects.toThrow('error');
    });
    it('should throw error verifyOcmcPin ', async () => {
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.verifyOcmcPin('1','123')).rejects.toThrow('error');
    });
    it('should throw error retrieveByDefendantId ', async () => {
      const mockPost = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.retrieveByDefendantId(appReq)).rejects.toThrow('error');
    });
    it('should throw error retrieveByDefendantId ', async () => {
      const mockPut = jest.fn().mockImplementation(() => {
        throw new Error('error');
      });
      mockedAxios.create.mockReturnValueOnce({put: mockPut} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);
      //Then
      await expect(civilServiceClient.updateTaskStatus('123',appReq)).rejects.toThrow('error');
    });
    it('should throw error assignDefendantToClaim when post promise rejects', async () => {
      const mockPost = jest.fn().mockRejectedValue(new Error('error'));
      mockedAxios.create.mockReturnValueOnce({post: mockPost} as unknown as AxiosInstance);
      const civilServiceClient = new CivilServiceClient(baseUrl);

      await expect(civilServiceClient.assignDefendantToClaim('1', appReq, '123')).rejects.toThrow('error');
    });
  });
});
