import request from 'supertest';
const Redis: typeof import('ioredis').default = require('ioredis-mock');
import {JSDOM} from 'jsdom';
process.env.NODE_ENV = 'test';
import '../../setup/testSetup';
import {civilServiceClientMock} from '../../setup/sharedMocks';
import {app} from '../../../main/app';
import {
  HAS_ANYTHING_CHANGED_URL,
  IS_CASE_READY_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL,
  REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL,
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
import {CaseState} from '../../../main/common/form/models/claimDetails';
import {CaseDocument} from '../../../main/common/models/document/caseDocument';
import {applicationNoticeUrl} from 'common/utils/externalURLs';
import {asUser, installSessionUserInjector} from '../../setup/sessionHelper';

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

const setDraftClaim = async (claim: Claim) => {
  await app.locals.draftStoreClient.flushdb();
  await app.locals.draftStoreClient.set('12345', JSON.stringify({id: claim.id, case_data: claim}));
};

describe('Integration: case progression trial arrangements, documents and reconsideration', () => {
  beforeAll(() => {
    installSessionUserInjector();
    jest.spyOn(draftStoreService, 'generateRedisKey').mockReturnValue('12345');
  });

  beforeEach(async () => {
    app.locals.draftStoreClient = new Redis();
    const claim = buildClaim();
    claim.ccdState = CaseState.CASE_PROGRESSION;
    civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(claim);
    await setDraftClaim(claim);
  });

  afterEach(() => {
    app.locals.draftStoreClient.disconnect();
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

  it('accepts a request to review an order and continues to check your answers', async () => {
    const page = await request(app).get(route(REQUEST_FOR_RECONSIDERATION_URL));
    expect(page.status).toBe(200);
    expect(page.text).toContain('How and why do you want the order changed?');

    const postResponse = await request(app).post(route(REQUEST_FOR_RECONSIDERATION_URL)).send({textArea: 'The hearing date should move'});
    expect(postResponse.status).toBe(302);
    expect(postResponse.header.location).toContain(route(REQUEST_FOR_RECONSIDERATION_CYA_URL));
  });

  describe.each([
    {entry: REQUEST_FOR_RECONSIDERATION_URL, summary: REQUEST_FOR_RECONSIDERATION_CYA_URL, confirmation: REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL, role: CaseRole.CLAIMANT},
    {entry: REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, summary: REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, confirmation: REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL, role: CaseRole.DEFENDANT},
  ])('$entry', ({entry, summary, confirmation, role}) => {
    let live: Claim;
    const closedUrl = route(entry) + '?reviewUnavailable=true';
    beforeEach(async () => {
      live = buildClaim();
      live.caseRole = role;
      live.totalClaimAmount = 1000;
      live.ccdState = CaseState.CASE_PROGRESSION;
      live.caseProgression = {requestForReconsiderationDeadline: new Date(Date.now() + 86400000)};
      await setDraftClaim(live);
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(live);
    });

    it.each(['hearing listed', 'deadline passed'])('closes the form and direct submit when %s', async reason => {
      if (reason === 'hearing listed') live.ccdState = CaseState.HEARING_READINESS;
      else live.caseProgression.requestForReconsiderationDeadline = new Date(Date.now() - 1);
      for (const path of [entry, summary]) {
        const page = await request(app).get(route(path)).expect(200);
        const doc = new JSDOM(page.text).window.document;
        expect(doc.querySelector('h1')?.textContent.trim()).toBe('You can no longer request a review of this order');
        expect(doc.querySelector('main form')).toBeNull();
      }
      await request(app).post(route(summary)).expect(303).expect('Location', closedUrl);
      expect(civilServiceClientMock.submitRequestForReconsideration).not.toHaveBeenCalled();
    });

    it('keeps the rejected answer and shows application guidance on GET in both languages', async () => {
      const textArea = 'My reasons for asking the court to review this order';
      await request(app).post(route(entry)).send({textArea}).expect(302).expect('Location', route(summary));
      expect((await request(app).get(route(summary)).expect(200)).text).toContain(textArea);
      const {CivilServiceClient} = jest.requireActual<typeof import('client/civilServiceClient')>('client/civilServiceClient');
      const client = new CivilServiceClient('');
      const post = jest.spyOn(client.client, 'post').mockRejectedValue({
        response: {status: 422, data: {callbackErrors: ['You can only request a reconsideration where a Legal Advisor has drawn the SDO.']}},
      });
      civilServiceClientMock.submitRequestForReconsideration.mockImplementationOnce(client.submitRequestForReconsideration.bind(client));
      const rejected = await request(app).post(route(summary)).set(asUser('citizen'))
        .expect(303).expect('Location', closedUrl);
      expect(post).toHaveBeenCalledTimes(1);
      let location = rejected.header.location;
      for (const [heading, link] of [
        ['You can no longer request a review of this order', 'Make an application to the court'],
        ['Ni allwch ofyn am adolygiad o’r gorchymyn hwn mwyach', 'Gwneud cais i’r llys'],
      ]) {
        const page = await request(app).get(location).expect(200);
        const doc = new JSDOM(page.text).window.document;
        expect(doc.querySelector('h1')?.textContent.trim()).toBe(heading);
        expect(doc.title.trim()).toContain(heading);
        expect(doc.title).toContain(CLAIM_ID);
        const advice = Array.from(doc.querySelectorAll('a')).find(a => a.textContent.trim() === link);
        expect(advice?.getAttribute('href')).toBe(applicationNoticeUrl);
        expect(doc.querySelector('main form')).toBeNull();
        location = route(entry) + doc.querySelector('a.language').getAttribute('href');
      }
      expect((await request(app).get(location).expect(200)).text).toContain('You can no longer request a review of this order');
      expect((await request(app).get(route(entry)).expect(200)).text).toContain(textArea);
      expect(civilServiceClientMock.submitRequestForReconsideration).toHaveBeenCalledTimes(1);
    });

    it('keeps text entered while the case was moving to a hearing state', async () => {
      await request(app).get(route(entry)).expect(200);
      live.ccdState = CaseState.HEARING_READINESS;
      const textArea = 'I was still writing when the hearing was listed';
      await request(app).post(route(entry)).send({textArea}).expect(303).expect('Location', closedUrl);
      live.ccdState = CaseState.CASE_PROGRESSION;
      expect((await request(app).get(route(entry)).expect(200)).text).toContain(textArea);
      expect(civilServiceClientMock.submitRequestForReconsideration).not.toHaveBeenCalled();
    });

    it('keeps a newer answer saved while CCD is accepting the first one', async () => {
      const original = 'My checked answer';
      const updated = 'My later edit';
      await request(app).post(route(entry)).send({textArea: original}).expect(302);
      civilServiceClientMock.submitRequestForReconsideration.mockImplementationOnce(async () => {
        await request(app).post(route(entry)).send({textArea: updated}).expect(302);
        return live;
      });
      await request(app).post(route(summary)).expect(302).expect('Location', route(confirmation));
      expect((await request(app).get(route(entry)).expect(200)).text).toContain(updated);
    });

    it('still confirms CCD acceptance if clearing the draft fails', async () => {
      await request(app).post(route(entry)).send({textArea: 'My checked answer'}).expect(302);
      civilServiceClientMock.submitRequestForReconsideration.mockImplementationOnce(async () => {
        jest.spyOn(app.locals.draftStoreClient, 'eval').mockRejectedValueOnce(new Error('Redis unavailable'));
        return live;
      });
      await request(app).post(route(summary)).expect(302).expect('Location', route(confirmation));
      expect(civilServiceClientMock.submitRequestForReconsideration).toHaveBeenCalledTimes(1);
    });

    it.each([true, false])('submits an eligible answer and shows confirmation with a supplied deadline = %s', async hasDeadline => {
      if (!hasDeadline) delete live.caseProgression.requestForReconsiderationDeadline;
      const textArea = 'Please review the directions';
      const ownDraft = role === CaseRole.CLAIMANT ? 'requestForReviewClaimant' : 'requestForReviewDefendant';
      const otherDraft = role === CaseRole.CLAIMANT ? 'requestForReviewDefendant' : 'requestForReviewClaimant';
      const cached = Object.assign(new Claim(), live, {caseProgression: {...live.caseProgression, [otherDraft]: {textArea: 'Other party’s draft'}}});
      await setDraftClaim(cached);
      live.caseProgression.requestForReconsiderationDocument = {documentLink: {document_binary_url: '/documents/review-pdf/binary'}} as CaseDocument;
      civilServiceClientMock.submitRequestForReconsideration.mockResolvedValueOnce(live);
      await request(app).post(route(entry)).send({textArea}).expect(302);
      await request(app).post(route(summary)).expect(302).expect('Location', route(confirmation));
      const field = role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant';
      expect(civilServiceClientMock.submitRequestForReconsideration).toHaveBeenCalledWith(CLAIM_ID, {[field]: textArea}, expect.anything());
      const saved = await draftStoreService.getCaseDataFromStore('12345');
      expect(saved.caseProgression[ownDraft]).toBeUndefined();
      expect(saved.caseProgression[otherDraft].textArea).toBe('Other party’s draft');
      expect(saved.caseProgression.requestForReconsiderationDeadline).toEqual(live.caseProgression.requestForReconsiderationDeadline?.toISOString());
      const receipt = await request(app).get(route(confirmation)).expect(200);
      expect(receipt.text).not.toContain('Invalid DateTime');
      const heading = role === CaseRole.CLAIMANT ? 'You’ve asked the court to review order' : 'Your comments have been submitted successfully.';
      expect(new JSDOM(receipt.text).window.document.querySelector('h1')?.textContent.trim()).toBe(heading);
    });
  });
});
