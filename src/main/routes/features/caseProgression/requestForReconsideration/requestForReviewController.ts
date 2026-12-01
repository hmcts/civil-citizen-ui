import {NextFunction, RequestHandler, Response, Router} from 'express';
import {
  DASHBOARD_CLAIMANT_URL, DEFENDANT_SUMMARY_URL,
  REQUEST_FOR_RECONSIDERATION_URL,
} from 'routes/urls';
import {Claim} from 'models/claim';
import {GenericForm} from 'form/models/genericForm';
import {
  getRequestForReviewForm,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewService';
import {RequestForReviewForm} from 'models/caseProgression/requestForReconsideration/requestForReviewForm';
import {
  getButtonContent, getNameRequestForReconsideration,
  getRequestForReviewContent,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {loadReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {checkReviewAvailability, getReviewDraftClaim, continueReview, validRevision} from './reconsiderationHandlers';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const requestForReviewViewPath = 'features/caseProgression/requestForReconsideration/request-for-review.njk';
const requestForReviewController = Router();

requestForReviewController.get(REQUEST_FOR_RECONSIDERATION_URL, checkReviewAvailability('request'), (async (req, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getReviewDraftClaim(claimId, req, res);
    const reviewAttempt = await loadReviewDraft(req, claim, res.locals.reviewOrder);
    const form = new GenericForm(getRequestForReviewForm(claim));
    await renderView(res, claimId, claim, form, reviewAttempt, claim.caseProgression?.[getNameRequestForReconsideration(claim)]?.revision);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

requestForReviewController.post(REQUEST_FOR_RECONSIDERATION_URL, checkReviewAvailability('request'), (async (req, res, next) => {
  try {
    let textArea = req.body.textArea;
    if (textArea == null) {
      textArea = '';
    }
    const form = new GenericForm(new RequestForReviewForm(textArea));
    const claimId = getRouteParam(req, 'id');
    const claim: Claim = await getReviewDraftClaim(claimId, req, res);
    const attempt = validRevision(req.body.reviewAttempt);
    if (!attempt) {
      return renderView(res, claimId, claim, form, await loadReviewDraft(req, claim, res.locals.reviewOrder));
    }
    await continueReview(req as AppRequest, res, 'request', claim, form.model.textArea, attempt);
  } catch (error) {
    next(error);
  }
})as RequestHandler);

async function renderView(res: Response, claimId: string, claim: Claim, form: GenericForm<RequestForReviewForm>, reviewAttempt: string, draftToken = reviewAttempt) {

  let dashboardUrl;
  if (claim.isClaimant()) {
    dashboardUrl = constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL);
  } else {
    dashboardUrl = constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL);
  }
  const pageTitle = 'PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MICRO_TEXT';
  res.render(requestForReviewViewPath, {
    form, reviewAttempt, draftToken,
    requestForReviewContents: getRequestForReviewContent(claim, claimId),
    buttonContents: getButtonContent(claimId, draftToken), dashboardUrl, pageTitle});
}
export default requestForReviewController;
