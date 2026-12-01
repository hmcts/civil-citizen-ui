import {Response} from 'express';
import {CaseRole} from 'form/models/caseRoles';
import {Claim} from 'models/claim';
import {Party} from 'models/party';
import {AppRequest} from 'models/AppRequest';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getClaimById} from 'modules/utilityService';
import {saveReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import requestForReviewController from 'routes/features/caseProgression/requestForReconsideration/requestForReviewController';
import {REQUEST_FOR_RECONSIDERATION_CYA_URL, REQUEST_FOR_RECONSIDERATION_URL} from 'routes/urls';
import {createMockResponse, getRouteHandler} from '../../../../../utils/getRouteHandler';

jest.mock('modules/utilityService', () => ({
  getClaimById: jest.fn(),
}));

jest.mock('services/features/caseProgression/requestForReconsideration/reviewSubmission', () => ({
  saveReviewDraft: jest.fn(),
  loadReviewDraft: jest.fn(),
}));

const mockGetClaimById = getClaimById as jest.Mock;
const mockSaveReviewDraft = saveReviewDraft as jest.Mock;

const attempt = '3d6b0fa6-afa8-4032-be21-79a7ad1993ac';
const claimId = '1645882162449409';
const viewPath = 'features/caseProgression/requestForReconsideration/request-for-review.njk';

const claimWithRole = (caseRole: CaseRole): Claim => {
  const claim = new Claim();
  claim.caseRole = caseRole;
  claim.totalClaimAmount = 1000;
  claim.applicant1 = new Party();
  return claim;
};

describe('Request for Review', () => {
  const getHandler = getRouteHandler(requestForReviewController, 'get', REQUEST_FOR_RECONSIDERATION_URL);
  const postHandler = getRouteHandler(requestForReviewController, 'post', REQUEST_FOR_RECONSIDERATION_URL);

  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveReviewDraft.mockResolvedValue('saved');
  });

  describe('on GET', () => {
    it('renders the review page for a defendant', async () => {
      mockGetClaimById.mockResolvedValue(claimWithRole(CaseRole.DEFENDANT));
      const res = {...createMockResponse(), locals: {reviewOrder: {id: 'current-order', caseVersion: 1}}};

      await getHandler(
        {params: {id: claimId}} as unknown as AppRequest,
        res as unknown as Response,
        jest.fn(),
      );

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        form: expect.anything(),
        pageTitle: 'PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MICRO_TEXT',
        requestForReviewContents: expect.anything(),
        buttonContents: expect.anything(),
      }));
    });

    it('calls next when the claim cannot be loaded', async () => {
      const error = new Error('redis failure');
      mockGetClaimById.mockRejectedValue(error);
      const next = jest.fn();

      await getHandler(
        {params: {id: claimId}} as unknown as AppRequest,
        createMockResponse() as unknown as Response,
        next,
      );

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('on POST', () => {
    it('saves the requested changes and redirects to check your answers', async () => {
      mockGetClaimById.mockResolvedValue(claimWithRole(CaseRole.DEFENDANT));
      const res = {...createMockResponse(), locals: {reviewOrder: {id: 'current-order', caseVersion: 1}}};
      const req = {params: {id: claimId}, body: {reviewAttempt: attempt, textArea: 'Changes requested'}} as unknown as AppRequest;

      await postHandler(req, res as unknown as Response, jest.fn());

      expect(mockSaveReviewDraft).toHaveBeenCalledWith(
        req,
        'requestForReviewDefendant',
        'Changes requested',
        attempt,
        res.locals.reviewOrder,
        'request',
      );
      expect(res.redirect).toHaveBeenCalledWith(constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_CYA_URL));
    });

    it('saves an empty comment when the text area is missing', async () => {
      mockGetClaimById.mockResolvedValue(claimWithRole(CaseRole.CLAIMANT));
      const res = {...createMockResponse(), locals: {reviewOrder: {id: 'current-order', caseVersion: 1}}};
      const req = {params: {id: claimId}, body: {reviewAttempt: attempt}} as unknown as AppRequest;

      await postHandler(req, res as unknown as Response, jest.fn());

      expect(mockSaveReviewDraft).toHaveBeenCalledWith(
        req,
        'requestForReviewClaimant',
        '',
        attempt,
        res.locals.reviewOrder,
        'request',
      );
    });
  });
});
