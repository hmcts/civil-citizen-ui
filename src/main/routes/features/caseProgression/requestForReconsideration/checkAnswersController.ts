import {NextFunction, RequestHandler, Response, Router} from 'express';
import {Claim} from 'common/models/claim';
import {AppRequest} from 'common/models/AppRequest';
import {
  REQUEST_FOR_RECONSIDERATION_URL,
  REQUEST_FOR_RECONSIDERATION_CYA_URL,
} from 'routes/urls';
import {
  getCaseInfoContents, getRequestForReviewForm, getSummarySections,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getReviewCancelUrl} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {loadReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {checkReviewAvailability, getReviewDraftClaim, submitReview} from './reconsiderationHandlers';
import {getRouteParam} from 'common/utils/routeParamUtils';

const checkAnswersViewPath = 'features/caseProgression/requestForReconsideration/check-answers';
const requestForReconsiderationCheckAnswersController = Router();

function renderView(res: Response, claim: Claim, claimId: string, lang: string) {
  const saved = getRequestForReviewForm(claim);
  if (!saved?.revision || typeof saved.textArea !== 'string') {
    res.redirect(constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_URL));
    return;
  }
  const caseInfoContents = getCaseInfoContents(claimId, claim);
  const backLinkUrl = constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_URL);
  const summarySections = getSummarySections(claimId, claim, lang);
  const cancelUrl = getReviewCancelUrl(claimId, saved.revision);
  res.render(checkAnswersViewPath, {reviewRevision: saved.revision, summarySections, caseInfoContents, backLinkUrl, cancelUrl});
}

requestForReconsiderationCheckAnswersController.get(REQUEST_FOR_RECONSIDERATION_CYA_URL, checkReviewAvailability('request'),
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

requestForReconsiderationCheckAnswersController.post(REQUEST_FOR_RECONSIDERATION_CYA_URL, checkReviewAvailability('request'), submitReview('request'));

export default requestForReconsiderationCheckAnswersController;
