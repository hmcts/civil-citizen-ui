import {Response} from 'express';
import {CivilServiceClient} from 'client/civilServiceClient';
import {ReviewUnavailableError} from 'client/common/error/reconsiderationRejection';
import {CaseRole} from 'form/models/caseRoles';
import {CaseState} from 'form/models/claimDetails';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {getClaimById} from 'modules/utilityService';
import {checkReviewAvailability, handleReviewSubmitError, submitReview} from 'routes/features/caseProgression/requestForReconsideration/reconsiderationHandlers';
import {DASHBOARD_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, REQUEST_FOR_RECONSIDERATION_CYA_URL, REQUEST_FOR_RECONSIDERATION_URL} from 'routes/urls';
import {createMockResponse} from '../../../../../utils/getRouteHandler';

jest.mock('modules/utilityService', () => ({getClaimById: jest.fn()}));
jest.mock('modules/draft-store/draftStoreService', () => ({
  generateRedisKey: jest.fn(() => 'case-and-user'),
  updateJourneyClaim: jest.fn(),
}));

const id = '1645882162449409';
const closedUrl = (entry: string) => entry.replace(':id', id) + '?reviewUnavailable=true';
const req = (method: string, path: string, textArea?: string) =>
  ({params: {id}, route: {path}, method, query: {}, body: textArea === undefined ? undefined : {textArea}} as unknown as AppRequest);

describe('reconsideration handlers', () => {
  let live: Claim;
  let cached: Partial<Claim>;
  const res = {...createMockResponse(), locals: {lang: 'en'}};
  const response = res as unknown as Response;
  const next = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    live = Object.assign(new Claim(), {ccdState: CaseState.HEARING_READINESS, caseRole: CaseRole.CLAIMANT});
    cached = undefined;
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(live);
    jest.mocked(updateJourneyClaim).mockImplementation(async (_key, update) => {
      const updated = update(cached);
      if (updated) cached = updated;
      return updated;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('lets an eligible citizen continue without changing the draft', async () => {
    live.ccdState = CaseState.CASE_PROGRESSION;
    await checkReviewAvailability(req('GET', REQUEST_FOR_RECONSIDERATION_URL), response, next);
    expect(next).toHaveBeenCalledWith();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(updateJourneyClaim).not.toHaveBeenCalled();
  });

  it('retains text entered after listing, even if the draft expired', async () => {
    await checkReviewAvailability(req('POST', REQUEST_FOR_RECONSIDERATION_URL, 'My reasons'), response, next);
    expect(cached).toMatchObject({ccdState: CaseState.HEARING_READINESS, caseProgression: {requestForReviewClaimant: {textArea: 'My reasons'}}});
    expect(res.redirect).toHaveBeenCalledWith(303, closedUrl(REQUEST_FOR_RECONSIDERATION_URL));
  });

  it('saves defendant comments alongside an existing claimant answer', async () => {
    live.caseRole = CaseRole.DEFENDANT;
    cached = {caseProgression: {requestForReviewClaimant: {textArea: 'Their reasons'}}};
    await checkReviewAvailability(req('POST', REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, 'My comments'), response, next);
    expect(cached.caseProgression).toEqual({
      requestForReviewClaimant: {textArea: 'Their reasons'}, requestForReviewDefendant: {textArea: 'My comments'},
    });
    expect(res.redirect).toHaveBeenCalledWith(303, closedUrl(REQUEST_FOR_RECONSIDERATION_COMMENTS_URL));
  });

  it('shows the existing review page without a form when the case is closed', async () => {
    await checkReviewAvailability(req('GET', REQUEST_FOR_RECONSIDERATION_URL), response, next);
    expect(res.render).toHaveBeenCalledWith('features/caseProgression/requestForReconsideration/request-for-review.njk',
      expect.objectContaining({claimId: id, dashboardUrl: DASHBOARD_URL}));
    expect(res.render.mock.calls[0][1].form).toBeUndefined();
    expect(updateJourneyClaim).not.toHaveBeenCalled();
  });

  it.each([
    [REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, '   ', REQUEST_FOR_RECONSIDERATION_COMMENTS_URL],
    [REQUEST_FOR_RECONSIDERATION_CYA_URL, 'Old answer', REQUEST_FOR_RECONSIDERATION_URL],
  ])('redirects a closed POST to %s without overwriting the draft', async (path, text, entry) => {
    await checkReviewAvailability(req('POST', path, text), response, next);
    expect(updateJourneyClaim).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(303, closedUrl(entry));
  });

  it('forwards a failed live claim read', async () => {
    const error = new Error('Case unavailable');
    jest.mocked(CivilServiceClient.prototype.retrieveClaimDetails).mockRejectedValueOnce(error);
    await checkReviewAvailability(req('GET', REQUEST_FOR_RECONSIDERATION_URL), response, next);
    expect(next).toHaveBeenCalledWith(error);
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it.each([
    ['Submitted', undefined], ['Newer edit', 'Newer edit'], [undefined, undefined],
  ])('clears only the accepted answer when the current draft contains %p', async (currentText, expected) => {
    live.caseProgression = {requestForReviewClaimant: {textArea: 'Submitted'}};
    cached = {caseProgression: {requestForReviewDefendant: {textArea: 'Their comments'}}};
    if (currentText !== undefined) cached.caseProgression.requestForReviewClaimant = {textArea: currentText};
    jest.mocked(getClaimById).mockResolvedValue(live);
    const submit = jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(live);
    const request = req('POST', REQUEST_FOR_RECONSIDERATION_CYA_URL);
    await submitReview(id, request);
    expect(submit).toHaveBeenCalledWith(id, {requestForReviewCommentsClaimant: 'Submitted'}, request);
    expect(cached.caseProgression.requestForReviewClaimant).toEqual(expected === undefined ? undefined : {textArea: expected});
    expect(cached.caseProgression.requestForReviewDefendant.textArea).toBe('Their comments');
  });

  it('keeps the draft and redirects a rejected submission to the review page', async () => {
    const error = new ReviewUnavailableError();
    const request = req('POST', REQUEST_FOR_RECONSIDERATION_CYA_URL);
    jest.mocked(getClaimById).mockResolvedValue(live);
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockRejectedValue(error);
    await expect(submitReview(id, request)).rejects.toBe(error);
    expect(updateJourneyClaim).not.toHaveBeenCalled();
    handleReviewSubmitError(error, request, response, next);
    expect(res.redirect).toHaveBeenCalledWith(303, closedUrl(REQUEST_FOR_RECONSIDERATION_URL));
  });

  it('leaves an expired draft empty after an optional request without reasons succeeds', async () => {
    jest.mocked(getClaimById).mockResolvedValue(live);
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(live);
    await submitReview(id, req('POST', REQUEST_FOR_RECONSIDERATION_CYA_URL));
    expect(cached).toBeUndefined();
    await expect(jest.mocked(updateJourneyClaim).mock.results[0].value).resolves.toBeUndefined();
  });

  it('allows confirmation after acceptance if Redis cleanup fails', async () => {
    jest.mocked(getClaimById).mockResolvedValue(live);
    jest.spyOn(CivilServiceClient.prototype, 'submitRequestForReconsideration').mockResolvedValue(live);
    jest.mocked(updateJourneyClaim).mockRejectedValueOnce(new Error('Cache unavailable'));
    await expect(submitReview(id, req('POST', REQUEST_FOR_RECONSIDERATION_CYA_URL))).resolves.toBeUndefined();
  });
});
