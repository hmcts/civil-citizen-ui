import {Request, Response, Router} from 'express';
import {JSDOM} from 'jsdom';
import Redis from 'ioredis';
import {CivilServiceClient} from 'client/civilServiceClient';
import {ReconsiderationRejection} from 'client/common/error/reconsiderationRejection';
import {CaseRole} from 'form/models/caseRoles';
import {Claim} from 'models/claim';
import {CaseState} from 'form/models/claimDetails';
import {AppRequest} from 'models/AppRequest';
import {getCaseDataFromStore, updateFieldDraftClaimFromStore, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {getClaimById} from 'modules/utilityService';
import {getGaApplicationEntryUrl} from 'services/commons/generalApplicationHelper';
import {getReviewCancelUrl} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import confirmation from 'routes/features/caseProgression/requestForReconsideration/confirmationController';
import commentsConfirmation from 'routes/features/caseProgression/requestForReconsideration/commentsConfirmationController';
import cancel from 'routes/features/caseProgression/requestForReconsideration/cancelRequestForReconsiderationController';
import review from 'routes/features/caseProgression/requestForReconsideration/requestForReviewController';
import comments from 'routes/features/caseProgression/requestForReconsideration/requestForReviewCommentsController';
import reviewSummary from 'routes/features/caseProgression/requestForReconsideration/checkAnswersController';
import commentsSummary from 'routes/features/caseProgression/requestForReconsideration/checkAnswersCommentsController';
import {DASHBOARD_URL} from 'routes/urls';
import {getClaimRequestForReconsideration} from '../../../../../utils/mockClaimForCheckAnswers';
import {renderProductionPage} from '../../../../../utils/renderProductionPage';
import {formControlTranslate} from '../../../../../utils/renderFormControls';

import {app} from '../../../../../../main/app-instance';
import * as reviewSubmission from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';

const recordAcceptance = reviewSubmission.ReviewSubmission.prototype.accept;
const redis = new Redis(); // The unit-test setup supplies ioredis-mock.
const revision = 'fbf9aa20-ac8d-433c-bf10-a4882bf3d928';
const redisKey = '1645882162449409citizen';

jest.mock('modules/utilityService', () => ({getClaimById: jest.fn()}));
jest.mock('services/commons/generalApplicationHelper', () => ({getGaApplicationEntryUrl: jest.fn()}));

// Exercise the registered Express middleware and handlers without opening a listening socket.
function newSession() {
  return {user: {id: 'citizen'}, save: jest.fn((done: (err?: Error) => void) => done())};
}

function visit(router: Router, method: string, url: string, session = newSession(), body: Record<string, string> = {reviewRevision: revision}) {
  const query = Object.fromEntries(new URLSearchParams(url.split('?')[1]));
  const req = {method, url, cookies: {}, query, session, body} as unknown as Request;
  const res = {locals: {}, render: jest.fn(), redirect: jest.fn()};
  return new Promise<typeof res>((resolve, reject) => {
    res.render.mockImplementation(() => resolve(res));
    res.redirect.mockImplementation(() => resolve(res));
    router(req, res as unknown as Response, error => reject(error ?? new Error('Route did not respond')));
  });
}

const caseId = '1645882162449409';
const base = `/case/${caseId}/case-progression`;
const now = new Date('2026-07-01T15:00:00Z'); // 4pm in the UK.

describe.each([
  {name: 'request-for-reconsideration', form: review, summary: reviewSummary, role: CaseRole.CLAIMANT},
  {name: 'comments-for-reconsideration', form: comments, summary: commentsSummary, role: CaseRole.DEFENDANT},
])('$name', ({name, form, summary, role}) => {
  const startUrl = `${base}/${name}`;
  const summaryUrl = `${startUrl}/check-your-answers`;
  const view = 'features/caseProgression/requestForReconsideration/request-for-review.njk';
  const draftField = role === CaseRole.CLAIMANT ? 'requestForReviewClaimant' : 'requestForReviewDefendant';
  let latest: Claim;

  function confirmationUrl(token = revision) {
    const path = startUrl + '/confirmation';
    return form === review ? path + '?reviewRevision=' + token : path;
  }

  async function savedDraft() {
    const claim = await getCaseDataFromStore(redisKey, true);
    claim.caseRole = role;
    await reviewSubmission.loadReviewDraft({params: {id: caseId}, session: newSession()} as unknown as AppRequest, claim);
    return claim.caseProgression[draftField];
  }

  async function setCachedDeadline(deadline?: string) {
    await updateJourneyClaim(redisKey, current => {
      Object.assign(current.caseProgression, {requestForReconsiderationDeadline: deadline});
      return current;
    });
  }

  async function enter(textArea: string, session = newSession()) {
    const entry = await visit(form, 'GET', startUrl, session);
    return visit(form, 'POST', startUrl, session, {textArea, reviewAttempt: entry.render.mock.calls[0][1].reviewAttempt});
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    await redis.flushall();
    app.locals.draftStoreClient = redis;
    jest.spyOn(reviewSubmission.ReviewSubmission.prototype, 'accept');
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    latest = new Claim();
    latest.caseRole = role;
    latest.ccdState = CaseState.CASE_PROGRESSION;
    latest.caseProgression = {};
    // The HTTP client receives the CCD timestamp as a JSON string with sub-millisecond precision.
    Object.assign(latest, {lastModifiedDate: '2026-07-01T13:00:00.123456'});
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(latest);
    const cached = getClaimRequestForReconsideration();
    cached.caseRole = role;
    cached.totalClaimAmount = 1000;
    cached.caseProgression.requestForReconsiderationDeadline = new Date(now.getTime() + 86400000);
    cached.caseProgression.requestForReviewClaimant.revision = revision;
    cached.caseProgression.requestForReviewDefendant.revision = revision;
    await redis.set(redisKey, JSON.stringify({case_data: cached}), 'EX', 180 * 86400);
    jest.mocked(getClaimById).mockImplementation(() => getCaseDataFromStore(redisKey));
    jest.mocked(getGaApplicationEntryUrl).mockResolvedValue('/case/:id/general-application/application-type?linkFrom=reconsideration');
  });

  afterEach(() => jest.restoreAllMocks());

  it('stops entry and direct summary loads when the live deadline has passed', async () => {
    latest.caseProgression.requestForReconsiderationDeadline = new Date(now.getTime() - 1);
    for (const [router, url] of [[form, startUrl], [summary, summaryUrl]] as const) {
      const res = await visit(router, 'GET', url);
      expect(res.render).toHaveBeenCalledWith(view, expect.objectContaining({
        requestForReviewContents: expect.arrayContaining([
          expect.objectContaining({data: expect.objectContaining({text: 'ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW'})}),
        ]),
      }));
    }
    expect(getClaimById).not.toHaveBeenCalled();
    expect(reviewSubmission.ReviewSubmission.prototype.accept).not.toHaveBeenCalled();
  });

  it.each([undefined, 'invalid', '2026-07-01T16:00:00', '2026-07-01T16:00:01'])(
    'loads the cached answers when the live deadline is %s', async deadline => {
      // CCD serialises this LocalDateTime as an ISO string.
      Object.assign(latest.caseProgression, {requestForReconsiderationDeadline: deadline});
      await setCachedDeadline(deadline);
      const res = await visit(summary, 'GET', summaryUrl);
      expect(res.render).toHaveBeenCalledWith('features/caseProgression/requestForReconsideration/check-answers',
        expect.objectContaining({summarySections: expect.any(Object)}));
      expect(getClaimById).toHaveBeenCalled();
    });

  function order(id: string, date: string, type = 'SDO_ORDER') {
    return {id, value: {documentType: type, createdDatetime: date, documentLink: {document_url: '/documents/' + id}}};
  }

  it.each([
    {code: 'ENETUNREACH', syscall: 'connect'},
    {cause: {code: 'ETIMEDOUT', syscall: 'connect'}},
    {code: 'ERR_TLS_CERT_ALTNAME_INVALID'},
  ])('allows the saved review to be sent after a connection setup failure %j', async failure => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(Object.assign(new Error('could not connect'), failure)).mockResolvedValue(latest);
    await expect(visit(summary, 'POST', summaryUrl)).rejects.toThrow('could not connect');
    expect((await savedDraft()).revision).toBe(revision);
    const retry = await visit(summary, 'POST', summaryUrl);
    expect(retry.redirect).toHaveBeenCalledWith(confirmationUrl());
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it.each([{code: 'ETIMEDOUT', syscall: 'read'}, {code: 'ENETUNREACH', syscall: 'write'}])(
    'keeps the review pending when CCD may have received the write %j', async failure => {
      const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
        .mockRejectedValueOnce(Object.assign(new Error('lost response'), failure));
      await expect(visit(summary, 'POST', summaryUrl)).rejects.toThrow('lost response');
      expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1&reviewRevision=' + revision);
      expect(submit).toHaveBeenCalledTimes(1);
    });

  it('reconciles a pending submission on dashboard re-entry after a hearing is listed', async () => {
    const docField = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
    const textField = role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant';
    Object.assign(latest, {systemGeneratedCaseDocuments: [order('order', '2026-06-28T10:00:00')]});
    Object.assign(latest.caseProgression, {[docField]: {documentLink: {document_url: '/documents/original'}}});
    await enter('My checked answer');
    const token = (await savedDraft()).revision;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(Object.assign(new Error('lost response'), {status: 504}));
    await expect(visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token})).rejects.toThrow('lost response');
    latest.ccdState = CaseState.HEARING_READINESS;
    Object.assign(latest, {[textField]: 'My checked answer'});
    Object.assign(latest.caseProgression, {[docField]: {documentLink: {document_url: 'https://document-store/documents/original'}}});
    const pending = await visit(form, 'GET', startUrl);
    expect(JSON.stringify(pending.render.mock.calls[0][1])).toContain('COMMON.CONTACT_US_FOR_HELP.TITLE');
    expect(getGaApplicationEntryUrl).not.toHaveBeenCalled();
    Object.assign(latest.caseProgression, {[docField]: {documentLink: {document_url: '/documents/accepted'}}});
    expect((await visit(form, 'GET', startUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl(token));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('keeps each request confirmation tied to the submitted PDF and deadline across later orders and language changes', async () => {
    const entryUrl = base + '/request-for-reconsideration';
    const cyaUrl = entryUrl + '/check-your-answers';
    const docField = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration');
    async function send(id: string, issued: string, deadline: string) {
      Object.assign(latest, {systemGeneratedCaseDocuments: [order(id, issued)]});
      Object.assign(latest.caseProgression, {requestForReconsiderationDeadline: deadline});
      const entry = await visit(review, 'GET', entryUrl);
      await visit(review, 'POST', entryUrl, newSession(), {textArea: 'Review ' + id, reviewAttempt: entry.render.mock.calls[0][1].reviewAttempt});
      const token = (await savedDraft()).revision;
      submit.mockImplementationOnce(async () => {
        Object.assign(latest.caseProgression, {[docField]: {documentLink: {document_url: '/documents/pdf-' + id}}});
        return latest;
      });
      const post = await visit(reviewSummary, 'POST', cyaUrl, newSession(), {reviewRevision: token});
      const url = entryUrl + '/confirmation?reviewRevision=' + token;
      expect(post.redirect).toHaveBeenCalledWith(url);
      return {url, token};
    }
    const first = await send('first', '2026-06-26T10:00:00', '2026-07-03T23:30:00');
    const second = await send('second', '2026-07-01T12:00:00', '2026-07-08T23:30:00');
    expect((await visit(review, 'GET', entryUrl)).redirect).toHaveBeenCalledWith(303, second.url);
    expect((await visit(reviewSummary, 'POST', cyaUrl, newSession(), {reviewRevision: first.token})).redirect).toHaveBeenCalledWith(303, first.url);
    expect(submit).toHaveBeenCalledTimes(2);
    for (const lang of ['en', 'cy']) {
      const [template, locals] = (await visit(confirmation, 'GET', first.url + '&lang=' + lang)).render.mock.calls[0];
      const dom = new JSDOM(renderProductionPage(template, locals, lang));
      expect(dom.window.document.querySelector('.govuk-panel a')?.getAttribute('href')).toBe('/case/' + caseId + '/view-documents/pdf-first');
      expect(dom.window.document.querySelector('.language')?.getAttribute('href')).toContain('reviewRevision=' + first.token);
      if (lang === 'en') expect(dom.window.document.querySelector('main').textContent).toContain('3 July 2026');
      dom.window.close();
    }
    expect((await visit(confirmation, 'GET', second.url)).render.mock.calls[0][1].requestForReconsiderationDoc).toContain('/pdf-second');
    latest.caseRole = role === CaseRole.CLAIMANT ? CaseRole.DEFENDANT : CaseRole.CLAIMANT;
    expect((await visit(confirmation, 'GET', first.url)).render).not.toHaveBeenCalled();
  });

  it('omits unverified document and deadline details from a legacy receipt', async () => {
    const receiptKey = 'review-submission:{' + redisKey + '}:' + revision;
    await redis.set(receiptKey, 'request');
    Object.assign(latest.caseProgression, {
      requestForReconsiderationDeadline: new Date('2026-08-15'),
      requestForReconsiderationDocument: {documentLink: {document_binary_url: '/documents/newer/binary'}},
      requestForReconsiderationDocumentRes: {documentLink: {document_binary_url: '/documents/newer/binary'}},
    });
    const path = base + '/request-for-reconsideration/confirmation?reviewRevision=';
    const [template, locals] = (await visit(confirmation, 'GET', path + revision)).render.mock.calls[0];
    const dom = new JSDOM(renderProductionPage(template, locals, 'en'));
    expect(dom.window.document.querySelector('.govuk-panel a')).toBeNull();
    expect(dom.window.document.querySelector('main').textContent).not.toContain('15 August');
    dom.window.close();
    await redis.del(receiptKey);
    expect((await visit(confirmation, 'GET', path + revision)).render).not.toHaveBeenCalled();
    expect((await visit(confirmation, 'GET', path + 'invalid')).render).not.toHaveBeenCalled();
  });

  it('shows confirmed success if writing the receipt fails before Redis records it', async () => {
    const docField = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
    const submitted = Object.assign(new Claim(), latest, {caseProgression: {[docField]: {documentLink: {document_url: '/documents/confirmed'}}}});
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(submitted);
    jest.mocked(reviewSubmission.ReviewSubmission.prototype.accept).mockRejectedValueOnce(new Error('store unavailable'));
    const result = await visit(summary, 'POST', summaryUrl);
    if (form === review) {
      expect(result.render).toHaveBeenCalledWith('features/caseProgression/requestForReconsideration/confirmation.njk',
        expect.objectContaining({requestForReconsiderationDoc: '/case/' + caseId + '/view-documents/confirmed'}));
    } else {
      expect(result.redirect).toHaveBeenCalledWith(confirmationUrl());
    }
    Object.assign(latest.caseProgression, submitted.caseProgression);
    Object.assign(latest, {[role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant']:
      (await savedDraft()).textArea});
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it.each(['before', 'after'] as const)('remembers a confirmed CCD submission when Redis disconnects %s the receipt write', async when => {
    const evaluate = redis.eval.bind(redis);
    let interrupted = false;
    jest.spyOn(redis, 'eval').mockImplementation(async (...args) => {
      if (!interrupted && String(args[0]).includes("'nextAttempt', ARGV[7], 'receipt'")) {
        interrupted = true;
        if (when === 'after') await evaluate(...args);
        throw new Error('Redis disconnected');
      }
      return evaluate(...args);
    });
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(confirmationUrl());
    // A fresh case lookup can still return the version from before submission.
    const reopened = await visit(form, 'GET', startUrl, newSession());
    expect(interrupted).toBe(true);
    expect(reopened.redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect(await savedDraft()).toBeUndefined();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('uses the live party for the draft, the CCD payload and the completion check', async () => {
    const otherRole = role === CaseRole.CLAIMANT ? CaseRole.DEFENDANT : CaseRole.CLAIMANT;
    await updateJourneyClaim(redisKey, current => ({...current, caseRole: otherRole}));
    await enter('The current party’s answer');
    const checked = (await visit(summary, 'GET', summaryUrl)).render.mock.calls[0][1].reviewRevision;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: checked});
    const field = role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant';
    expect(submit.mock.calls[0][1]).toEqual({[field]: 'The current party’s answer'});
    expect((await visit(form, 'GET', startUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl(checked));
  });

  it('blocks a fresh form for this order after acceptance and permits a later order', async () => {
    const first = order('first', '2026-06-28T10:00:00');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first]});
    await enter('For the first order');
    const original = (await savedDraft()).revision;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: original});
    // Even a live read that has not caught up with CCD acceptance must block another write.
    expect((await visit(form, 'GET', startUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl(original));
    expect((await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: original})).redirect)
      .toHaveBeenCalledWith(303, confirmationUrl(original));
    expect(submit).toHaveBeenCalledTimes(1);
    Object.assign(latest, {systemGeneratedCaseDocuments: [first, order('second', '2026-07-01T13:00:00')]});
    await enter('For the replacement');
    const next = (await savedDraft()).revision;
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: next});
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('uses the live review document for this party and order when there is no local receipt', async () => {
    const claimant = role === CaseRole.CLAIMANT;
    const ownFlag = claimant ? 'orderRequestedForReviewClaimant' : 'orderRequestedForReviewDefendant';
    const otherFlag = claimant ? 'orderRequestedForReviewDefendant' : 'orderRequestedForReviewClaimant';
    const ownDoc = claimant ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
    const otherDoc = claimant ? 'requestForReconsiderationDocumentRes' : 'requestForReconsiderationDocument';
    const first = order('first', '2026-06-28T10:00:00');
    const acceptedDoc = order('recorded', '2026-06-29T10:00:00', 'REQUEST_FOR_RECONSIDERATION').value;
    Object.assign(latest, {systemGeneratedCaseDocuments: [first], [otherFlag]: 'Yes'});
    Object.assign(latest.caseProgression, {[otherDoc]: acceptedDoc});
    await enter('My own comments');
    const token = (await savedDraft()).revision;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration');
    Object.assign(latest, {[ownFlag]: 'Yes'});
    Object.assign(latest.caseProgression, {[ownDoc]: acceptedDoc});
    expect((await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token})).redirect)
      .toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect((await visit(form, 'GET', startUrl)).redirect).toHaveBeenCalledWith(303, `/case/${caseId}/view-orders-and-notices`);
    expect(submit).not.toHaveBeenCalled();
    Object.assign(latest, {systemGeneratedCaseDocuments: [first, order('second', '2026-07-01T13:00:00')]});
    expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form).toBeDefined();
  });

  it('cancels only the draft version visible on the page', async () => {
    const first = order('first', '2026-06-28T10:00:00');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first]});
    await enter('First answer');
    const old = (await visit(summary, 'GET', summaryUrl)).render.mock.calls[0][1].cancelUrl;
    const entry = (await visit(form, 'GET', startUrl)).render.mock.calls[0];
    const page = new JSDOM(renderProductionPage(entry[0], entry[1], 'en'));
    const entryCancel = page.window.document.querySelector('form a').getAttribute('href');
    page.window.close();
    expect(entryCancel).toBe(old);
    await enter('Edited answer');
    await visit(cancel, 'GET', entryCancel);
    expect((await savedDraft()).textArea).toBe('Edited answer');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first, order('second', '2026-07-01T13:00:00')]});
    await enter('Replacement order');
    await visit(cancel, 'GET', old);
    expect((await savedDraft()).textArea).toBe('Replacement order');
    const current = (await visit(summary, 'GET', summaryUrl)).render.mock.calls[0][1].cancelUrl;
    await visit(cancel, 'GET', current);
    expect(await savedDraft()).toBeUndefined();
  });

  it('uses the latest SDO plus seven calendar days only when there is no explicit deadline', async () => {
    Object.assign(latest, {systemGeneratedCaseDocuments: [
      order('old', '2026-06-01T15:00:00'), order('current', '2026-06-24T15:00:00'), order('notice', '2026-07-01T15:00:00', 'HEARING_NOTICE'),
    ]});
    const entry = await visit(form, 'GET', startUrl);
    expect(entry.render.mock.calls[0][1].form).toBeDefined();
    jest.mocked(Date.now).mockReturnValue(now.getTime() + 1);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration');
    for (const [router, url] of [[form, startUrl], [summary, summaryUrl]] as const) {
      expect((await visit(router, 'GET', url)).render.mock.calls[0][1].form).toBeUndefined();
    }
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect(submit).not.toHaveBeenCalled();
    latest.caseProgression.requestForReconsiderationDeadline = new Date(now.getTime() + 86400000);
    expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form).toBeDefined();
  });

  it('requires the citizen to check their saved text again for a replacement order', async () => {
    const first = order('one', '2026-06-28T10:00:00');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first]});
    await enter('Text for the first order');
    const original = await savedDraft();
    const oldEntry = (await visit(form, 'GET', startUrl)).render.mock.calls[0][1].reviewAttempt;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(new ReconsiderationRejection('ineligible')).mockResolvedValue(latest);
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: original.revision});
    Object.assign(latest, {lastModifiedDate: '2026-07-01T14:00:00', systemGeneratedCaseDocuments: [first, order('two', '2026-07-01T13:59:00')]});
    const stale = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: original.revision});
    expect(stale.redirect).toHaveBeenCalledWith(303, startUrl);
    expect((await visit(summary, 'GET', summaryUrl)).redirect).toHaveBeenCalledWith(startUrl);
    await visit(form, 'POST', startUrl, newSession(), {textArea: 'A stale entry', reviewAttempt: oldEntry});
    expect(await savedDraft()).toEqual({textArea: 'Text for the first order', revision: undefined});
    expect(submit).toHaveBeenCalledTimes(1);
    await enter('Checked for the new order');
    const updated = await savedDraft();
    expect(updated.revision).not.toBe(original.revision);
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: updated.revision});
    expect(Object.values(submit.mock.calls[1][1])).toEqual(['Checked for the new order']);
  });

  it('keeps the application link on a rejection tied to the rejected order', async () => {
    const first = order('original', '2026-06-28T10:00:00');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first]});
    await enter('Review the original order');
    const {revision: token} = await savedDraft();
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValueOnce(new ReconsiderationRejection('ineligible'));
    const post = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token});
    const receiptUrl = post.redirect.mock.calls[0][1];
    await visit(summary, 'GET', receiptUrl);
    const reference = jest.mocked(getGaApplicationEntryUrl).mock.lastCall[2];
    expect(reference).toMatch(/^[a-f0-9]{64}$/);

    Object.assign(latest, {systemGeneratedCaseDocuments: [first, order('replacement', '2026-07-01T10:00:00')]});
    latest.ccdState = CaseState.HEARING_READINESS;
    await visit(summary, 'GET', receiptUrl + '&lang=cy');
    expect(getGaApplicationEntryUrl).toHaveBeenLastCalledWith(latest, true, reference);
  });

  it('preserves the draft and avoids confirming or repeating a write when CCD returns a different order', async () => {
    const first = order('original', '2026-06-28T10:00:00');
    const second = order('replacement', '2026-07-01T10:00:00');
    Object.assign(latest, {systemGeneratedCaseDocuments: [first]});
    await enter('My answer for the original order');
    const draft = await savedDraft();
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockImplementationOnce(async () => {
      Object.assign(latest, {systemGeneratedCaseDocuments: [first, second]});
      const document = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
      Object.assign(latest.caseProgression, {[document]: {documentLink: {document_url: '/documents/replacement-review'}}});
      return latest;
    });
    const post = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: draft.revision});
    const receiptUrl = summaryUrl + '?notSubmitted=1&reviewRevision=' + draft.revision;
    expect(post.redirect).toHaveBeenCalledWith(303, receiptUrl);
    for (const lang of ['en', 'cy']) {
      const page = await visit(summary, 'GET', receiptUrl + '&lang=' + lang);
      const [template, locals] = page.render.mock.calls[0];
      const dom = new JSDOM(renderProductionPage(template, locals, lang));
      const main = dom.window.document.querySelector('main');
      expect(main.textContent).toContain(formControlTranslate(lang)('COMMON.CONTACT_US_FOR_HELP.TITLE'));
      expect(main.querySelector('a[href*="replacement-review"], .govuk-panel, form')).toBeNull();
      dom.window.close();
    }
    expect(await savedDraft()).toEqual(draft);
    expect(await redis.get(`review-submission:{${redisKey}}:${draftField}:completed:original`)).toBeNull();
    for (const orders of [[first], [first, second]]) {
      Object.assign(latest, {systemGeneratedCaseDocuments: orders});
      expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form).toBeUndefined();
      await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: draft.revision});
    }
    expect(submit).toHaveBeenCalledTimes(1);
    Object.assign(latest, {systemGeneratedCaseDocuments: [first, second, order('third', '2026-07-01T12:00:00')]});
    expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form).toBeDefined();
  });

  it.each([1, 2])('releases a definitive rejection after %i unsuccessful Redis writes', async failures => {
    const session = newSession();
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(new ReconsiderationRejection('ineligible')).mockResolvedValue(latest);
    const evalCommand = redis.eval.bind(redis);
    let remaining = failures;
    jest.spyOn(redis, 'eval').mockImplementation((...args) => {
      if (remaining && String(args[0]).includes("local owner = redis.call('GET', KEYS[1])")) {
        remaining--;
        return Promise.reject(new Error('Redis temporarily unavailable'));
      }
      return evalCommand(...args);
    });
    const post = await visit(summary, 'POST', summaryUrl, session);
    expect(JSON.stringify(post.render.mock.calls[0][1])).toContain('ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW');
    expect(remaining).toBe(0);
    expect((await savedDraft()).revision).toBe(revision);
    // A new browser session can continue after the immediate retry. During a longer
    // outage the original session can restore the receipt on its next authorised visit.
    const returning = failures === 1 ? newSession() : session;
    Object.assign(latest, {lastModifiedDate: '2026-07-01T14:10:01.000001'});
    await enter('Updated reasons after CCD corrected the case', returning);
    const updated = await savedDraft();
    const retry = await visit(summary, 'POST', summaryUrl, returning, {reviewRevision: updated.revision});
    expect(retry.redirect).toHaveBeenCalledWith(confirmationUrl(updated.revision));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('protects a newer pending submission when replaying a rejection whose acknowledgement was lost', async () => {
    const session = newSession();
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(new ReconsiderationRejection('ineligible'))
      .mockRejectedValueOnce(Object.assign(new Error('CCD response lost'), {status: 504}));
    const evalCommand = redis.eval.bind(redis);
    let writes = 0;
    jest.spyOn(redis, 'eval').mockImplementation(async (...args) => {
      if (String(args[0]).includes("local owner = redis.call('GET', KEYS[1])")) {
        if (++writes === 1) {
          await evalCommand(...args);
          throw new Error('Redis acknowledgement lost');
        }
        if (writes === 2) throw new Error('Redis temporarily unavailable');
      }
      return evalCommand(...args);
    });
    await visit(summary, 'POST', summaryUrl, session);
    Object.assign(latest, {lastModifiedDate: '2026-07-01T15:01:00'});
    await enter('Another answer after the case changed');
    const updated = await savedDraft();
    const body = {reviewRevision: updated.revision};
    await expect(visit(summary, 'POST', summaryUrl, newSession(), body)).rejects.toThrow('CCD response lost');

    const oldReceipt = summaryUrl + '?notSubmitted=1&reviewRevision=' + revision;
    const page = await visit(summary, 'GET', oldReceipt, session);
    expect(JSON.stringify(page.render.mock.calls[0][1])).toContain('COMMON.CONTACT_US_FOR_HELP.TITLE');
    const retry = await visit(summary, 'POST', summaryUrl, newSession(), body);
    expect(retry.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1&reviewRevision=' + updated.revision);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(await savedDraft()).toEqual(updated);
  });

  it('keeps newly typed text when an order is replaced before Continue', async () => {
    Object.assign(latest, {systemGeneratedCaseDocuments: [order('one', '2026-06-28T10:00:00')]});
    const entry = await visit(form, 'GET', startUrl);
    const attempt = entry.render.mock.calls[0][1].reviewAttempt;
    Object.assign(latest, {systemGeneratedCaseDocuments: [order('two', '2026-07-01T13:00:00')]});
    const stale = await visit(form, 'POST', startUrl, newSession(), {reviewAttempt: attempt, textArea: 'Just typed'});
    expect(stale.redirect).toHaveBeenCalledWith(startUrl);
    expect((await visit(summary, 'GET', summaryUrl)).redirect).toHaveBeenCalledWith(startUrl);
    const page = (await visit(form, 'GET', startUrl)).render.mock.calls[0][1];
    expect(page.form.model.textArea).toBe('Just typed');
    expect(page.reviewAttempt).not.toBe(attempt);
  });

  it('allows a different order to be reviewed while the earlier result is unresolved', async () => {
    Object.assign(latest, {systemGeneratedCaseDocuments: [order('one', '2026-06-28T10:00:00')]});
    await enter('First order');
    const token = (await savedDraft()).revision;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), {status: 504})).mockResolvedValue(latest);
    await expect(visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token})).rejects.toThrow('timeout');
    Object.assign(latest, {systemGeneratedCaseDocuments: [order('two', '2026-07-01T13:00:00')]});
    await enter('For the second order');
    const nextRevision = (await savedDraft()).revision;
    const result = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: nextRevision});
    expect(result.redirect).toHaveBeenCalledWith(confirmationUrl(nextRevision));
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('reconciles a lost CCD response only for the same party, a new document and matching text', async () => {
    const docField = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocument' : 'requestForReconsiderationDocumentRes';
    const textField = role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant';
    const otherField = role === CaseRole.CLAIMANT ? 'requestForReconsiderationDocumentRes' : 'requestForReconsiderationDocument';
    const oldDocument = {documentLink: {document_url: '/documents/old'}};
    const newDocument = {documentLink: {document_url: '/documents/accepted'}};
    Object.assign(latest.caseProgression, {[docField]: oldDocument});
    await enter('My checked text');
    const token = (await savedDraft()).revision;
    const retry = () => visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token});
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValue(Object.assign(new Error('gateway timed out'), {status: 504}));
    await expect(retry()).rejects.toThrow('gateway timed out');
    jest.mocked(Date.now).mockReturnValue(now.getTime() + 301_000);
    const receiptUrl = summaryUrl + '?notSubmitted=1&reviewRevision=' + token;
    Object.assign(latest, {[textField]: 'My checked text'});
    Object.assign(latest.caseProgression, {[otherField]: newDocument});
    expect((await retry()).redirect).toHaveBeenCalledWith(303, receiptUrl);
    const guidance = (await visit(summary, 'GET', receiptUrl)).render.mock.calls[0][1];
    expect(JSON.stringify(guidance)).toContain('COMMON.CONTACT_US_FOR_HELP.TITLE');
    Object.assign(latest.caseProgression, {[docField]: newDocument});
    Object.assign(latest, {[textField]: 'Different answer'});
    expect((await retry()).redirect).toHaveBeenCalledWith(303, receiptUrl);
    Object.assign(latest, {[textField]: 'My checked text'});
    expect((await visit(summary, 'GET', receiptUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl(token));
    expect((await retry()).redirect).toHaveBeenCalledWith(303, confirmationUrl(token));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await savedDraft()).toBeUndefined();
  });

  it('requires a recorded rejection before showing application guidance for an open review', async () => {
    const res = await visit(summary, 'GET', `${summaryUrl}?notSubmitted=1`);
    expect(res.render).toHaveBeenCalledWith('features/caseProgression/requestForReconsideration/check-answers', expect.any(Object));
  });

  it.each([
    ['2026-07-01T16:00:00', '2026-07-01T15:30:00Z', true],
    ['2026-07-01T16:00:00', '2026-07-01T16:00:00Z', true],
    ['2026-07-01T16:00:00', '2026-07-01T16:00:00.001Z', false],
    ['2026-07-01T16:00:00+01:00', '2026-07-01T15:00:00.001Z', false],
    ['2026-12-01T16:00:00', '2026-12-01T16:00:00.001Z', false],
  ] as const)('checks a direct POST with deadline %s at %s', async (deadline, time, canSubmit) => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse(time));
    Object.assign(latest.caseProgression, {requestForReconsiderationDeadline: deadline});
    await setCachedDeadline(deadline);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    const result = await visit(summary, 'POST', summaryUrl);
    expect(submit).toHaveBeenCalledTimes(canSubmit ? 1 : 0);
    expect(reviewSubmission.ReviewSubmission.prototype.accept).toHaveBeenCalledTimes(canSubmit ? 1 : 0);
    if (!canSubmit) expect(result.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
  });

  it('blocks dashboard re-entry and a stale submit until CCD changes the case', async () => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(new ReconsiderationRejection('ineligible')).mockResolvedValue(latest);
    const firstSession = newSession();
    await visit(summary, 'POST', summaryUrl, firstSession);
    expect(firstSession.save).not.toHaveBeenCalled();
    const session = newSession();
    for (const [router, url] of [[form, startUrl], [summary, summaryUrl]] as const) {
      const page = await visit(router, 'GET', url, session);
      expect(page.render.mock.calls[0][0]).toBe(view);
      expect(page.render.mock.calls[0][1].form).toBeUndefined();
    }
    const stale = await visit(summary, 'POST', summaryUrl, session);
    expect(stale.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(reviewSubmission.ReviewSubmission.prototype.accept).not.toHaveBeenCalled();

    Object.assign(latest, {lastModifiedDate: '2026-07-01T13:00:00.123457'});
    const refreshed = await visit(summary, 'GET', summaryUrl + '?notSubmitted=1&lang=cy', session);
    expect(refreshed.render.mock.calls[0][1].reviewRevision).toBe(revision);
    const reopened = await visit(form, 'GET', startUrl, session);
    expect(reopened.render.mock.calls[0][1].form).toBeDefined();
    const accepted = await visit(summary, 'POST', summaryUrl, session);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(accepted.redirect).toHaveBeenCalledWith(confirmationUrl());
    expect(reviewSubmission.ReviewSubmission.prototype.accept).toHaveBeenCalledTimes(1);
    const fields = (await getCaseDataFromStore(redisKey)).caseProgression;
    const claimant = role === CaseRole.CLAIMANT;
    expect(await savedDraft()).toBeUndefined();
    expect(fields[claimant ? 'requestForReviewDefendant' : 'requestForReviewClaimant'].textArea).toBeTruthy();
    expect(fields.requestForReconsiderationDeadline).toBeDefined();
  });

  it.each(['delayed', 'unknown'] as const)('allows a fresh attempt after a %s rejection', async reason => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(new ReconsiderationRejection(reason)).mockResolvedValue(latest);
    const session = newSession();
    await visit(summary, 'POST', summaryUrl, session);
    const entry = await visit(form, 'GET', startUrl, session);
    expect(entry.render.mock.calls[0][1].form).toBeDefined();
    await visit(summary, 'POST', summaryUrl, session);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(reviewSubmission.ReviewSubmission.prototype.accept).toHaveBeenCalledTimes(1);
  });

  it('shows the rejection receipt without blocking future attempts when CCD omits its revision', async () => {
    latest.lastModifiedDate = undefined;
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValueOnce(new ReconsiderationRejection('ineligible'));
    const session = newSession();
    const rejected = await visit(summary, 'POST', summaryUrl, session);
    const receipt = await visit(summary, 'GET', rejected.redirect.mock.calls[0][1], session);
    expect(receipt.render.mock.calls[0][0]).toBe(view);
    const entry = await visit(form, 'GET', startUrl, session);
    expect(entry.render.mock.calls[0][1].form).toBeDefined();
  });

  it('shares an eligibility rejection across both routes for the same citizen and case', async () => {
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValueOnce(new ReconsiderationRejection('ineligible'));
    const session = newSession();
    await visit(summary, 'POST', summaryUrl, session);
    const otherCase = await visit(form, 'GET', startUrl.replace(caseId, '1645882162449410'), session);
    expect(otherCase.render.mock.calls[0][1].form).toBeDefined();
    const otherJourney = form === review ? comments : review;
    const otherName = form === review ? 'comments-for-reconsideration' : 'request-for-reconsideration';
    const other = await visit(otherJourney, 'GET', base + '/' + otherName, session);
    expect(other.render.mock.calls[0][1].form).toBeUndefined();
  });

  it('replays acceptance even if Redis loses the acknowledgement after recording it', async () => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    jest.mocked(reviewSubmission.ReviewSubmission.prototype.accept).mockImplementationOnce(async function(this: reviewSubmission.ReviewSubmission, ...args) {
      await recordAcceptance.apply(this, args);
      throw new Error('Redis acknowledgement lost');
    });
    const accepted = await visit(summary, 'POST', summaryUrl);
    if (form === review) {
      expect(accepted.render).toHaveBeenCalledWith('features/caseProgression/requestForReconsideration/confirmation.njk', expect.any(Object));
    } else {
      expect(accepted.redirect).toHaveBeenCalledWith(confirmationUrl());
    }
    const repeated = await visit(summary, 'POST', summaryUrl);
    expect(repeated.redirect).toHaveBeenCalledWith(303, confirmationUrl());
    const otherSummary = summary === reviewSummary ? commentsSummary : reviewSummary;
    const otherName = summary === reviewSummary ? 'comments-for-reconsideration' : 'request-for-reconsideration';
    const other = await visit(otherSummary, 'POST', `${base}/${otherName}/check-your-answers`);
    expect(other.redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('submits exactly the answers saved and displayed by the original entry form', async () => {
    const session = newSession();
    const entered = await enter('My saved answer', session);
    expect(entered.redirect).toHaveBeenCalledWith(summaryUrl);
    const answers = await visit(summary, 'GET', summaryUrl, session);
    const savedRevision = answers.render.mock.calls[0][1].reviewRevision;
    expect(savedRevision).toEqual(expect.any(String));
    expect(savedRevision).not.toBe(revision);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    await visit(summary, 'POST', summaryUrl, session, {reviewRevision: revision});
    expect(submit).not.toHaveBeenCalled();
    await visit(summary, 'POST', summaryUrl, session, {reviewRevision: savedRevision});
    const ccdField = role === CaseRole.CLAIMANT ? 'requestForReviewCommentsClaimant' : 'requestForReviewCommentsDefendant';
    expect(submit.mock.calls[0][1]).toEqual({[ccdField]: 'My saved answer'});
    expect(await savedDraft()).toBeUndefined();
  });

  it('preserves a later edit and replays the old confirmation without submitting either draft again', async () => {
    let newRevision: string;
    const answers = await visit(summary, 'GET', summaryUrl);
    const [template, locals] = answers.render.mock.calls[0];
    const page = new JSDOM(renderProductionPage(template + '.njk', locals, 'en'));
    const token = page.window.document.querySelector<HTMLInputElement>('input[name="reviewRevision"]').value;
    page.window.close();
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockImplementationOnce(async () => {
      await enter('Later edit');
      newRevision = (await savedDraft()).revision;
      return latest;
    });
    const first = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token});
    expect(first.redirect).toHaveBeenCalledWith(confirmationUrl(token));
    const retained = await savedDraft();
    expect(retained.textArea).toBe('Later edit');
    expect(retained.revision).not.toBe(newRevision);
    const oldEdit = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: newRevision});
    expect(oldEdit.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    const repeated = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: token});
    expect(repeated.redirect).toHaveBeenCalledWith(303, confirmationUrl(token));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(submit.mock.calls[0][1])).not.toContain('Later edit');
  });

  it('keeps the rejected attempt visible when CCD changes the case during submission', async () => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockImplementationOnce(async () => {
      Object.assign(latest, {lastModifiedDate: '2026-07-01T14:59:00'});
      throw new ReconsiderationRejection('ineligible');
    });
    const session = newSession();
    const post = await visit(summary, 'POST', summaryUrl, session);
    // Even another browser session for the same citizen can read this revision's receipt.
    const receipt = await visit(summary, 'GET', post.redirect.mock.calls[0][1], newSession());
    expect(receipt.render).toHaveBeenCalledWith(view, expect.objectContaining({
      languageToggleQuery: `notSubmitted=1&reviewRevision=${revision}`,
      requestForReviewContents: expect.arrayContaining([
        expect.objectContaining({data: expect.objectContaining({text: 'ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW'})}),
      ]),
    }));
    expect(receipt.render.mock.calls[0][1].form).toBeUndefined();
    expect((await visit(form, 'GET', startUrl, session)).render.mock.calls[0][1].form).toBeDefined();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('blocks the first visit and a direct submit after the case leaves an allowed state', async () => {
    latest.ccdState = CaseState.HEARING_READINESS;
    latest.caseProgression.requestForReconsiderationDeadline = new Date(now.getTime() + 86400000);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration');
    for (const [router, url] of [[form, startUrl], [summary, summaryUrl]] as const) {
      const page = await visit(router, 'GET', url);
      expect(page.render.mock.calls[0][0]).toBe(view);
      expect(page.render.mock.calls[0][1].form).toBeUndefined();
    }
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(['dashboard', 'hearing-fee'])('retains an edit saved during a %s refresh', async refresh => {
    const {getDashboardClaimById, refreshDraftStoreClaimFrom} = jest.requireActual('modules/utilityService');
    const session = newSession();
    const req = {params: {id: caseId}, session} as unknown as AppRequest;
    let finish: (claim: Claim) => void;
    const response = new Promise<Claim>(resolve => { finish = resolve; });
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockReturnValueOnce(response);
    const refreshing = refresh === 'dashboard' ? getDashboardClaimById(caseId, req, true) : refreshDraftStoreClaimFrom(req, true);
    await enter('Later edit', session);
    const edited = (await savedDraft());
    finish(latest);
    await refreshing;
    expect(edited.textArea).toBe('Later edit');
    expect(await savedDraft()).toEqual(edited);
  });

  it('sends only one CCD event when two copies of the same form arrive together', async () => {
    let started: () => void;
    let finish: (claim: Claim) => void;
    const inFlight = new Promise<void>(resolve => { started = resolve; });
    const response = new Promise<Claim>(resolve => { finish = resolve; });
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockImplementationOnce(() => {
      started();
      return response;
    }).mockResolvedValue(latest);
    const first = visit(summary, 'POST', summaryUrl);
    await inFlight;
    // The first CCD write may still be running after a gateway timeout.
    jest.mocked(Date.now).mockReturnValue(now.getTime() + 301_000);
    const original = (await savedDraft());
    await enter(original.textArea, newSession());
    expect((await savedDraft()).revision).toBe(revision);
    const second = await visit(summary, 'POST', summaryUrl);
    const receiptUrl = summaryUrl + '?notSubmitted=1&reviewRevision=' + revision;
    expect(second.redirect).toHaveBeenCalledWith(303, receiptUrl);
    expect((await visit(summary, 'GET', receiptUrl)).render.mock.calls[0][1].form).toBeUndefined();
    // A genuinely different edit can be saved while the original is in flight.
    await enter('Edited while submitting', newSession());
    const edited = (await savedDraft());
    const overlapping = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: edited.revision});
    const editedReceipt = summaryUrl + '?notSubmitted=1&reviewRevision=' + edited.revision;
    expect(overlapping.redirect).toHaveBeenCalledWith(303, editedReceipt);
    expect((await visit(summary, 'GET', editedReceipt)).render.mock.calls[0][1].form).toBeUndefined();
    expect(submit).toHaveBeenCalledTimes(1);
    finish(latest);
    await first;
    expect((await savedDraft()).textArea).toBe(edited.textArea);
    expect((await savedDraft()).revision).not.toBe(edited.revision);
    expect((await visit(summary, 'GET', receiptUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl());
    const edit = await visit(summary, 'GET', editedReceipt);
    expect(edit.render.mock.calls[0][1].form).toBeUndefined();
    expect(edit.render.mock.calls[0][1].reviewRevision).toBeUndefined();
    expect((await savedDraft()).textArea).toBe(edited.textArea);
    const replay = await visit(summary, 'POST', summaryUrl);
    expect(replay.redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it.each(['replayed', 'lost'] as const)('recovers when the Redis reservation acknowledgement is %s', async acknowledgement => {
    const evaluate = redis.eval.bind(redis);
    let interrupted = false;
    jest.spyOn(redis, 'eval').mockImplementation(async (...args) => {
      if (!interrupted && String(args[0]).includes("return 'reserved'")) {
        interrupted = true;
        expect(await evaluate(...args)).toBe('reserved');
        if (acknowledgement === 'lost') throw new Error('Redis acknowledgement lost');
      }
      return evaluate(...args);
    });
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    const first = await visit(summary, 'POST', summaryUrl);
    if (acknowledgement === 'lost') {
      expect(submit).not.toHaveBeenCalled();
      expect((await savedDraft()).revision).toBe(revision);
      const receiptUrl = summaryUrl + '?notSubmitted=1&reviewRevision=' + revision;
      expect(first.redirect).toHaveBeenCalledWith(303, receiptUrl);
      const page = await visit(summary, 'GET', receiptUrl);
      expect(JSON.stringify(page.render.mock.calls[0][1])).toContain('COMMON.TECHNICAL_PROBLEMS');
      expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(confirmationUrl());
    } else {
      expect(first.redirect).toHaveBeenCalledWith(confirmationUrl());
    }
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, confirmationUrl());
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('checks the current answer again if Redis replays a reservation after an edit', async () => {
    const evaluate = redis.eval.bind(redis);
    let replayed = false;
    jest.spyOn(redis, 'eval').mockImplementation(async (...args) => {
      if (!replayed && String(args[0]).includes("return 'reserved'")) {
        replayed = true;
        expect(await evaluate(...args)).toBe('reserved');
        await enter('Corrected answer before the reservation was acknowledged');
      }
      return evaluate(...args);
    });
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    const stale = await visit(summary, 'POST', summaryUrl);
    expect(stale.redirect).toHaveBeenCalledWith(303, summaryUrl);
    expect(submit).not.toHaveBeenCalled();
    const updated = await savedDraft();
    expect(updated.textArea).toBe('Corrected answer before the reservation was acknowledged');
    const next = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: updated.revision});
    expect(next.redirect).toHaveBeenCalledWith(confirmationUrl(updated.revision));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('preserves a pending submission owned by another request after a Redis reservation error', async () => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
      .mockRejectedValueOnce(Object.assign(new Error('CCD response lost'), {status: 504}));
    await expect(visit(summary, 'POST', summaryUrl)).rejects.toThrow('CCD response lost');
    await enter('A different draft in another tab');
    const draft = await savedDraft();
    const evaluate = redis.eval.bind(redis);
    let interrupted = false;
    jest.spyOn(redis, 'eval').mockImplementation(async (...args) => {
      if (!interrupted && String(args[0]).includes("return 'reserved'")) {
        interrupted = true;
        expect(await evaluate(...args)).toBe('pending');
        throw new Error('Redis acknowledgement lost');
      }
      return evaluate(...args);
    });
    const body = {reviewRevision: draft.revision};
    await visit(summary, 'POST', summaryUrl, newSession(), body);
    const retry = await visit(summary, 'POST', summaryUrl, newSession(), body);
    expect(retry.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1&reviewRevision=' + draft.revision);
    expect(interrupted).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await savedDraft()).toEqual(draft);
  });

  it.each([undefined, CaseRole.CREATOR])('keeps the saved draft when role %s does not identify the citizen’s party', async unconfirmedRole => {
    await enter('Keep my checked answer');
    const draft = await savedDraft();
    latest.caseRole = unconfirmedRole;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    const page = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: draft.revision});
    expect(submit).not.toHaveBeenCalled();
    expect(JSON.stringify(page.render.mock.calls[0][1])).toContain('COMMON.CONTACT_US_FOR_HELP.TITLE');
    expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form).toBeUndefined();
    const cancellation = getReviewCancelUrl(caseId, draft.revision);
    expect((await visit(cancel, 'GET', cancellation)).redirect).toHaveBeenCalledWith(DASHBOARD_URL);
    const confirmed = await visit(form === review ? confirmation : commentsConfirmation, 'GET', confirmationUrl(draft.revision));
    expect(confirmed.redirect).toHaveBeenCalledWith(DASHBOARD_URL);
    expect(await savedDraft()).toEqual(draft);
    latest.caseRole = role;
    expect((await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: draft.revision})).redirect)
      .toHaveBeenCalledWith(confirmationUrl(draft.revision));
  });

  it('keeps a later edit when the dashboard updates individual case fields', async () => {
    const stale = await getCaseDataFromStore(redisKey);
    const session = newSession();
    await enter('Later edit', session);
    jest.mocked(getClaimById).mockResolvedValueOnce(stale);
    const req = {params: {id: caseId}, session} as unknown as AppRequest;
    await updateFieldDraftClaimFromStore(caseId, req, 'responseClaimTrack', 'SMALL_CLAIM');
    const stored = await getCaseDataFromStore(redisKey);
    expect(stored.responseClaimTrack).toBe('SMALL_CLAIM');
    expect((await savedDraft()).textArea).toBe('Later edit');
  });

  it('retains the typed answer when an entry form predates attempt identifiers', async () => {
    const session = newSession();
    const legacy = await visit(form, 'POST', startUrl, session, {textArea: 'Previously typed answer'});
    const {form: restored, reviewAttempt} = legacy.render.mock.calls[0][1];
    expect(restored.model.textArea).toBe('Previously typed answer');
    const continued = await visit(form, 'POST', startUrl, session, {textArea: restored.model.textArea, reviewAttempt});
    expect(continued.redirect).toHaveBeenCalledWith(summaryUrl);
    expect((await savedDraft()).textArea).toBe('Previously typed answer');
  });

  it('confirms only the accepted text when an old entry form is posted again', async () => {
    const session = newSession();
    const firstTab = await visit(form, 'GET', startUrl, session);
    const oldAttempt = firstTab.render.mock.calls[0][1].reviewAttempt;
    const secondTab = await visit(form, 'GET', startUrl, session);
    expect(secondTab.render.mock.calls[0][1].reviewAttempt).toBe(oldAttempt);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    await visit(summary, 'POST', summaryUrl, session);
    const acceptedText = firstTab.render.mock.calls[0][1].form.model.textArea;
    const oldForm = await visit(form, 'POST', startUrl, session, {textArea: acceptedText, reviewAttempt: oldAttempt});
    expect(oldForm.redirect).toHaveBeenCalledWith(303, confirmationUrl());
    const changed = await visit(form, 'POST', startUrl, session, {textArea: 'Unsent edit', reviewAttempt: oldAttempt});
    expect(changed.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await savedDraft()).toEqual({textArea: 'Unsent edit', revision: undefined});
    const repeated = await visit(form, 'POST', startUrl, session, {textArea: 'Another stale edit', reviewAttempt: oldAttempt});
    expect(repeated.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect((await savedDraft()).textArea).toBe('Unsent edit');
  });

  it('keeps text entered while the case closes and shows guidance before asking for another answer', async () => {
    const entry = await visit(form, 'GET', startUrl);
    const reviewAttempt = entry.render.mock.calls[0][1].reviewAttempt;
    latest.ccdState = CaseState.HEARING_READINESS;
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration');
    const closed = await visit(form, 'POST', startUrl, newSession(), {textArea: 'Entered before hearing', reviewAttempt});
    expect((await savedDraft()).textArea).toBe('Entered before hearing');
    const guidance = await visit(summary, 'GET', closed.redirect.mock.calls[0][1]);
    expect(guidance.render.mock.calls[0][1].form).toBeUndefined();
    const blank = await visit(form, 'POST', startUrl, newSession(), {textArea: '', reviewAttempt});
    expect(blank.redirect).toHaveBeenCalledWith(303, summaryUrl + '?notSubmitted=1');
    expect(submit).not.toHaveBeenCalled();
  });

  it('renders guidance directly if storing the CCD rejection or selecting the online application route fails', async () => {
    jest.spyOn(reviewSubmission.ReviewSubmission.prototype, 'recordOutcome').mockRejectedValueOnce(new Error('Redis unavailable'));
    jest.mocked(getGaApplicationEntryUrl).mockRejectedValueOnce(new Error('feature flags unavailable'));
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValue(new ReconsiderationRejection('ineligible'));
    const rejected = await visit(summary, 'POST', summaryUrl);
    const [template, locals] = rejected.render.mock.calls[0];
    const page = new JSDOM(renderProductionPage(template, locals, 'en'));
    const link = Array.from(page.window.document.querySelectorAll('main a')).find(element => element.textContent.includes('Make an application'));
    expect(link?.getAttribute('href')).toBe('https://www.gov.uk/government/publications/form-n244-application-notice');
    page.window.close();
    expect((await savedDraft()).revision).toBe(revision);
  });

  it('recovers the rejected draft after a general application deletes the case cache', async () => {
    await enter('Retain this answer');
    const checked = await savedDraft();
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValue(new ReconsiderationRejection('ineligible'));
    await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: checked.revision});
    await redis.del(redisKey);
    expect(await savedDraft()).toEqual(checked);
  });

  it('shows a recorded rejection during a case-service failure and propagates access denials', async () => {
    const session = newSession();
    session.save.mockImplementation(done => done(new Error('session store unavailable')));
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValue(new ReconsiderationRejection('ineligible'));
    const rejected = await visit(summary, 'POST', summaryUrl, session);
    const receipt = rejected.redirect.mock.calls[0][1];
    const lookup = jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails');
    lookup.mockRejectedValueOnce(Object.assign(new Error('unavailable'), {status: 503}));
    const response = await visit(summary, 'GET', receipt, newSession());
    expect(response.render.mock.calls[0][1].requestForReviewContents).toEqual(expect.arrayContaining([
      expect.objectContaining({data: expect.objectContaining({text: 'ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW'})}),
    ]));
    lookup.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {status: 403}));
    await expect(visit(summary, 'GET', receipt, session)).rejects.toThrow('forbidden');
  });

  it('requires the draft shown on the answers page, including for a deliberately blank request', async () => {
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    const noToken = await visit(summary, 'POST', summaryUrl, newSession(), {});
    expect(noToken.redirect).toHaveBeenCalledWith(303, summaryUrl);
    const otherVersion = await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: '983228d1-d631-4c2c-8951-5236d67ad29d'});
    expect(otherVersion.redirect).toHaveBeenCalledWith(303, summaryUrl);
    expect(submit).not.toHaveBeenCalled();
  });

  it('restores legacy text and requires it to be checked before it can be sent', async () => {
    const stored = JSON.parse(await redis.get(redisKey));
    delete stored.case_data.caseProgression[draftField].revision;
    await redis.set(redisKey, JSON.stringify(stored));
    expect((await visit(summary, 'GET', summaryUrl)).redirect).toHaveBeenCalledWith(startUrl);
    expect((await visit(form, 'GET', startUrl)).render.mock.calls[0][1].form.model.textArea).toBeTruthy();
    await enter(stored.case_data.caseProgression[draftField].textArea);
    expect((await savedDraft()).revision).toBeTruthy();
  });

  it('accepts a deliberately blank request and requires text for comments', async () => {
    const stored = JSON.parse(await redis.get(redisKey));
    delete stored.case_data.caseProgression[draftField];
    await redis.set(redisKey, JSON.stringify(stored));
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(latest);
    expect((await visit(summary, 'POST', summaryUrl)).redirect).toHaveBeenCalledWith(303, startUrl);
    await enter('');
    const saved = await savedDraft();
    if (form === review) await visit(summary, 'POST', summaryUrl, newSession(), {reviewRevision: saved.revision});
    expect(submit).toHaveBeenCalledTimes(form === review ? 1 : 0);
  });

  it.each(['ineligible', 'delayed', 'unknown'] as const)(
    'keeps the draft after a %s rejection and allows refreshing the outcome without resubmitting', async reason => {
      const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration')
        .mockRejectedValue(new ReconsiderationRejection(reason));
      const session = newSession();
      const post = await visit(summary, 'POST', summaryUrl, session);
      const outcomeUrl = `${summaryUrl}?notSubmitted=1&reviewRevision=${revision}`;
      expect(post.redirect).toHaveBeenCalledWith(303, outcomeUrl);
      const result = await visit(summary, 'GET', outcomeUrl, session);
      const [template, locals] = result.render.mock.calls[0];
      expect(template).toBe(view);
      const guidance = {
        ineligible: 'ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW',
        delayed: 'COMMON.TECHNICAL_PROBLEMS',
        unknown: 'ERRORS.THERE_IS_A_PROBLEM',
      }[reason];
      for (const language of ['en', 'cy']) {
        const t = formControlTranslate(language);
        const dom = new JSDOM(renderProductionPage(template, locals, language));
        try {
          const main = dom.window.document.querySelector('main');
          expect(main.querySelector('h1').textContent).toBe(t('PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MICRO_TEXT'));
          expect(main.textContent).toContain(t(guidance));
          expect(main.querySelector('form')).toBeNull();
          const links = Array.from(main.querySelectorAll('a')).map(link => link.getAttribute('href'));
          expect(links).toContain(`/dashboard/${caseId}/${role === CaseRole.CLAIMANT ? 'claimantNewDesign' : 'defendant'}`);
          expect(links.includes(`/case/${caseId}/general-application/application-type?linkFrom=reconsideration`)).toBe(reason === 'ineligible');
          const toggle = dom.window.document.querySelector('.language');
          expect(toggle.getAttribute('href')).toBe(`?lang=${language === 'en' ? 'cy' : 'en'}&notSubmitted=1&reviewRevision=${revision}`);
        } finally {
          dom.window.close();
        }
      }
      expect(submit).toHaveBeenCalledTimes(1);
      expect(reviewSubmission.ReviewSubmission.prototype.accept).not.toHaveBeenCalled();
    });
});
