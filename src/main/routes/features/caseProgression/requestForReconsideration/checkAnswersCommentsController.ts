import {NextFunction, RequestHandler, Response, Router} from 'express';
import {Claim} from 'common/models/claim';
import {AppRequest} from 'common/models/AppRequest';
import {
  REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_URL,
} from 'routes/urls';
import {
  getRequestForReviewForm, getSummarySectionsComments,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getReviewCancelUrl} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {loadReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {checkReviewAvailability, getReviewDraftClaim, submitReview} from './reconsiderationHandlers';
import {
  getCommentsCYACaseInfoContents,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewCommentsService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const checkAnswersViewPath = 'features/caseProgression/requestForReconsideration/check-answers';
const requestForReconsiderationCommentsCheckAnswersController = Router();

function renderView(res: Response, claim: Claim, claimId: string, lang: string) {
  const saved = getRequestForReviewForm(claim);
  if (!saved?.revision || !saved.textArea) {
    res.redirect(constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL));
    return;
  }
  const caseInfoContents = getCommentsCYACaseInfoContents(claimId, claim);
  const backLinkUrl = constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL);
  const summarySections = getSummarySectionsComments(claimId, claim, lang);
  const cancelUrl = getReviewCancelUrl(claimId, saved.revision);
  res.render(checkAnswersViewPath, {reviewRevision: saved.revision, summarySections, caseInfoContents, backLinkUrl, cancelUrl});
}

requestForReconsiderationCommentsCheckAnswersController.get(REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, checkReviewAvailability('comments'),
  (  async (req: AppRequest, res: Response, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const lang = req.query.lang ? req.query.lang : req.cookies.lang;
      const claim = await getReviewDraftClaim(claimId, req, res);
      await loadReviewDraft(req, claim, res.locals.reviewOrder);

      renderView(res, claim, claimId, lang);
    } catch (error) {
      next(error);
    }
  })as RequestHandler);

requestForReconsiderationCommentsCheckAnswersController.post(REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, checkReviewAvailability('comments'), submitReview('comments'));

export default requestForReconsiderationCommentsCheckAnswersController;
