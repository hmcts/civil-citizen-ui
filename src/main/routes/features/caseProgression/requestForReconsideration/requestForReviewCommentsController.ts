import {NextFunction, RequestHandler, Response, Router} from 'express';
import {
  DASHBOARD_CLAIMANT_URL, DEFENDANT_SUMMARY_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_URL,
} from 'routes/urls';
import {Claim} from 'models/claim';
import {GenericForm} from 'form/models/genericForm';
import {RequestForReviewForm} from 'models/caseProgression/requestForReconsideration/requestForReviewForm';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {loadReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {
  getRequestForReviewCommentsForm,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewCommentsService';
import {
  RequestForReviewCommentsForm,
} from 'models/caseProgression/requestForReconsideration/requestForReviewCommentsForm';
import {
  getRequestForReviewCommentsContent,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewCommentsContent';
import {getButtonContent, getNameRequestForReconsideration} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {checkReviewAvailability, getReviewDraftClaim, continueReview, validRevision} from './reconsiderationHandlers';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const requestForReviewViewPath = 'features/caseProgression/requestForReconsideration/request-for-review.njk';
const requestForReviewCommentsController = Router();

requestForReviewCommentsController.get(REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, checkReviewAvailability('comments'), (async (req, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getReviewDraftClaim(claimId, req, res);
    const reviewAttempt = await loadReviewDraft(req, claim, res.locals.reviewOrder);
    const form = new GenericForm(getRequestForReviewCommentsForm(claim));
    renderView(res, claimId, claim, form, reviewAttempt, claim.caseProgression?.[getNameRequestForReconsideration(claim)]?.revision);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

requestForReviewCommentsController.post(REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, checkReviewAvailability('comments'), (async (req, res, next) => {
  try {
    const form = new GenericForm(new RequestForReviewCommentsForm(req.body.textArea));
    const claimId = getRouteParam(req, 'id');
    const claim = await getReviewDraftClaim(claimId, req, res);
    await form.validate();
    const attempt = validRevision(req.body.reviewAttempt);
    if (form.hasErrors() || !attempt) {
      renderView(res, claimId, claim, form, attempt ?? await loadReviewDraft(req, claim, res.locals.reviewOrder), validRevision(req.body.draftToken));
    } else {
      await continueReview(req as AppRequest, res, 'comments', claim, form.model.textArea, attempt);
    }
  } catch (error) {
    next(error);
  }
})as RequestHandler);

function renderView(res: Response, claimId: string, claim: Claim, form: GenericForm<RequestForReviewForm>, reviewAttempt: string, draftToken = reviewAttempt) {

  let dashboardUrl;
  if (claim.isClaimant()) {
    dashboardUrl = constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL);
  } else {
    dashboardUrl = constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL);
  }
  const pageTitle = 'PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW_COMMENTS.MICRO_TEXT';
  res.render(requestForReviewViewPath, {
    form, reviewAttempt, draftToken,
    requestForReviewContents: getRequestForReviewCommentsContent(claim, claimId),
    buttonContents: getButtonContent(claimId, draftToken), dashboardUrl, pageTitle});
}
export default requestForReviewCommentsController;
