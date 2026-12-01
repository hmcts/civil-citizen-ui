import request from 'supertest';
import Redis from 'ioredis';
import {JSDOM} from 'jsdom';
import {ReconsiderationRejection} from 'client/common/error/reconsiderationRejection';
import {civilServiceClientMock} from '../../setup/sharedMocks';
import {CaseState} from '../../../main/common/form/models/claimDetails';
process.env.NODE_ENV = 'test';
import '../../setup/testSetup';
import {app} from '../../../main/app';
import {
  HAS_ANYTHING_CHANGED_URL,
  IS_CASE_READY_URL,
  REQUEST_FOR_RECONSIDERATION_CYA_URL,
  REQUEST_FOR_RECONSIDERATION_URL,
  UPLOAD_YOUR_DOCUMENTS_URL,
} from '../../../main/routes/urls';
import {createClaimWithBasicApplicantDetails} from '../../../test/utils/mockClaimForCheckAnswers';
import * as draftStoreService from '../../../main/modules/draft-store/draftStoreService';
import {Claim} from '../../../main/common/models/claim';
import {CaseRole} from '../../../main/common/form/models/caseRoles';
import {PartyType} from '../../../main/common/models/partyType';
import {YesNo} from '../../../main/common/form/models/yesNo';

const CLAIM_ID = '000MC6281';

const route = (url: string): string => url.replace(':id', CLAIM_ID);

const buildClaim = (): Claim => {
  const claim = createClaimWithBasicApplicantDetails();
  claim.id = CLAIM_ID;
  claim.caseRole = CaseRole.CLAIMANT;
  claim.totalClaimAmount = 15000;
  claim.respondent1 = {
    type: PartyType.INDIVIDUAL,
    partyDetails: {partyName: 'Alex Defendant', firstName: 'Alex', lastName: 'Defendant'},
  } as Claim['respondent1'];
  return claim;
};

describe('Integration: case progression trial arrangements, documents and reconsideration', () => {
  beforeAll(() => {
    jest.spyOn(draftStoreService, 'generateRedisKey').mockReturnValue('12345');
  });

  beforeEach(async () => {
    const claim = buildClaim();
    app.locals.draftStoreClient = new Redis();
    await app.locals.draftStoreClient.set('12345', JSON.stringify({id: claim.id, case_data: claim}));
    civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(claim);
  });

  it('asks whether the case is ready and continues when the claimant answers yes', async () => {
    const page = await request(app).get(route(IS_CASE_READY_URL));
    expect(page.status).toBe(200);
    expect(page.text).toContain('Is the case ready for trial?');

    const invalid = await request(app).post(route(IS_CASE_READY_URL)).send({});
    expect(invalid.status).toBe(200);
    expect(invalid.text).toContain('Select Yes or No');

    const valid = await request(app).post(route(IS_CASE_READY_URL)).send({option: YesNo.YES});
    expect(valid.status).toBe(302);
    expect(valid.header.location).toContain(route(HAS_ANYTHING_CHANGED_URL));
  });

  it('renders the upload-documents start page', async () => {
    const response = await request(app).get(route(UPLOAD_YOUR_DOCUMENTS_URL));

    expect(response.status).toBe(200);
    expect(response.text).toContain('Upload your documents');
  });

  it.each(['rejects', 'accepts'])('shows the outcome after CCD %s a checked review', async outcome => {
    const claim = buildClaim();
    claim.totalClaimAmount = 1000;
    claim.ccdState = CaseState.CASE_PROGRESSION;
    claim.caseProgression = {requestForReconsiderationDeadline: new Date(Date.now() + 86400000)};
    await app.locals.draftStoreClient.set('12345', JSON.stringify({id: claim.id, case_data: claim}));
    civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(claim);
    const page = await request(app).get(route(REQUEST_FOR_RECONSIDERATION_URL));
    expect(page.status).toBe(200);
    expect(page.text).toContain('How and why do you want the order changed?');

    const entry = new JSDOM(page.text);
    const reviewAttempt = entry.window.document.querySelector<HTMLInputElement>('input[name="reviewAttempt"]').value;
    entry.window.close();
    const postResponse = await request(app).post(route(REQUEST_FOR_RECONSIDERATION_URL)).send({reviewAttempt, textArea: 'The hearing date should move'});
    expect(postResponse.status).toBe(302);
    expect(postResponse.header.location).toContain(route(REQUEST_FOR_RECONSIDERATION_CYA_URL));
    const answers = await request(app).get(postResponse.header.location);
    expect(answers.status).toBe(200);
    expect(answers.text).toContain('The hearing date should move');
    const document = new JSDOM(answers.text);
    const revision = document.window.document.querySelector<HTMLInputElement>('input[name="reviewRevision"]').value;
    document.window.close();
    if (outcome === 'accepts') {
      const submitted = Object.assign(new Claim(), claim, {
        caseProgression: {...claim.caseProgression, requestForReconsiderationDocument: {documentLink: {document_url: '/documents/accepted-review'}}},
      });
      civilServiceClientMock.submitRequestForReconsideration.mockResolvedValueOnce(submitted);
      const accepted = await request(app).post(postResponse.header.location).send({reviewRevision: revision});
      expect(accepted.status).toBe(302);
      const confirmed = await request(app).get(accepted.header.location);
      expect(confirmed.status).toBe(200);
      expect(confirmed.text).toContain(route('/case/:id/view-documents/accepted-review'));
      const reopened = await request(app).get(route(REQUEST_FOR_RECONSIDERATION_URL));
      expect(reopened.status).toBe(303);
      expect(reopened.header.location).toBe(accepted.header.location);
      return;
    }
    civilServiceClientMock.submitRequestForReconsideration.mockRejectedValueOnce(new ReconsiderationRejection('ineligible'));
    const rejected = await request(app).post(postResponse.header.location).send({reviewRevision: revision});
    expect(rejected.status).toBe(303);
    const guidance = await request(app).get(rejected.header.location);
    expect(guidance.status).toBe(200);
    expect(guidance.text).toContain('Make an application to the court');
    expect(guidance.text).not.toContain('name="reviewRevision"');
    await app.locals.draftStoreClient.del('12345');
    const saved = await app.locals.draftStoreClient.hget('review-submission:{12345}:requestForReviewClaimant', 'text');
    expect(saved).toBe('The hearing date should move');
  });
});
