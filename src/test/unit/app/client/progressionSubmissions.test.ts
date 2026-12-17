import {Response} from 'express';
import {Claim} from 'models/claim';
import {CaseRole} from 'form/models/caseRoles';
import {YesNo} from 'form/models/yesNo';
import {AppRequest} from 'models/AppRequest';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {ReferredToInTheStatementSection, UploadDocumentsUserForm} from 'models/caseProgression/uploadDocumentsUserForm';
import {CivilServiceClient} from 'client/civilServiceClient';
import {getClaimById} from 'modules/utilityService';
import {deleteDraftClaim} from 'modules/draft-store/draftStoreService';
import {saveUploadedDocuments} from 'services/features/caseProgression/checkYourAnswers/checkAnswersService';
import trialController from 'routes/features/caseProgression/trialArrangements/checkAnswersController';
import {TRIAL_ARRANGEMENTS_CHECK_YOUR_ANSWERS} from 'routes/urls';

jest.mock('modules/utilityService', () => ({getClaimById: jest.fn()}));
jest.mock('modules/draft-store/draftStoreService', () => ({deleteDraftClaim: jest.fn()}));
jest.mock('axios', () => ({
  ...jest.requireActual('axios'),
  default: {create: () => ({post: (...args: unknown[]) => mockPost(...args)})},
  __esModule: true,
}));

const mockPost = jest.fn();
const id = '1111222233334444';
const request = {params: {id}, session: {user: {id: 'citizen', accessToken: 'synthetic'}}, locals: {}} as unknown as AppRequest;
const link = {document_url: 'https://documents.example/documents/issued',
  document_binary_url: 'https://documents.example/documents/issued/binary', document_filename: 'TestJPEG.jpeg',
  document_hash: 'token-issued'};
const submitted = () => {
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost.mock.calls[0][0]).toBe('/cases/1111222233334444/citizen/citizen/event');
  return JSON.parse(JSON.stringify(mockPost.mock.calls[0][1]));
};

beforeEach(() => {
  mockPost.mockReset().mockResolvedValue({data: {id, state: 'CASE_PROGRESSION', case_data: {}}});
});
afterEach(() => { jest.restoreAllMocks(); });

it.each([CaseRole.CLAIMANT, CaseRole.DEFENDANT])('posts the referred document through the upload service for %s', async role => {
  jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(new Claim());
  const claimant = role === CaseRole.CLAIMANT;
  const draft = new Claim();
  draft.caseRole = role;
  draft.caseProgression = new CaseProgression();
  const documents = new UploadDocumentsUserForm();
  const referred = new ReferredToInTheStatementSection('01', '03', '2025');
  referred.typeOfDocument = 'Photograph';
  referred.witnessName = 'Witness';
  referred.caseDocument = {createdBy: 'citizen', documentLink: {...link}, documentType: null, documentSize: 42,
    documentName: link.document_filename, createdDatetime: new Date('2025-04-01T09:30:00Z')};
  documents.documentsReferred = [referred];
  draft.caseProgression[claimant ? 'claimantDocuments' : 'defendantDocuments'] = documents;
  await saveUploadedDocuments(draft, request);
  const {event, caseDataUpdate} = submitted();
  expect(event).toBe(claimant ? 'EVIDENCE_UPLOAD_APPLICANT' : 'EVIDENCE_UPLOAD_RESPONDENT');
  expect(caseDataUpdate[claimant ? 'documentReferredInStatement' : 'documentReferredInStatementRes']).toMatchObject([
    {id: expect.any(String), value: {createdDatetime: '2025-04-01T09:30:00.000Z', documentUpload: link}},
  ]);
  expect(caseDataUpdate[claimant ? 'documentReferredInStatementRes' : 'documentReferredInStatement']).toBeUndefined();
});

it('submits the claimant negative answer and changed requirements from the trial POST route', async () => {
  const claim = new Claim();
  claim.caseRole = CaseRole.CLAIMANT;
  claim.caseProgression = new CaseProgression();
  claim.caseProgression.claimantTrialArrangements = {isCaseReady: YesNo.NO,
    hasAnythingChanged: {option: YesNo.YES, textArea: 'Step-free access required'}, otherTrialInformation: 'Witness unavailable'};
  claim.caseProgression.defendantTrialArrangements = {isCaseReady: YesNo.YES,
    hasAnythingChanged: {option: YesNo.NO}, otherTrialInformation: 'Respondent only'};
  jest.mocked(getClaimById).mockResolvedValueOnce(claim);
  const route = trialController.stack.find(layer => layer.route?.path === TRIAL_ARRANGEMENTS_CHECK_YOUR_ANSWERS &&
    layer.route.stack.some(handler => handler.method === 'post'));
  const redirect = jest.fn();
  const next = jest.fn();
  await route.route.stack[0].handle(request, {redirect} as unknown as Response, next);
  expect(next).not.toHaveBeenCalled();
  expect(submitted()).toEqual({event: 'TRIAL_READINESS', caseDataUpdate: {
    trialReadyApplicant: 'No',
    applicantRevisedHearingRequirements: {revisedHearingRequirements: 'Yes', revisedHearingComments: 'Step-free access required'},
    applicantHearingOtherComments: {hearingOtherComments: 'Witness unavailable'},
  }});
  expect(deleteDraftClaim).toHaveBeenCalledWith(request);
  expect(redirect).toHaveBeenCalledTimes(1);
});
