import {NextFunction, RequestHandler, Response, Router} from 'express';
import {Claim} from 'common/models/claim';
import {AppRequest} from 'common/models/AppRequest';
import {
  REQUEST_FOR_RECONSIDERATION_CANCEL_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL,
  REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL,
} from 'routes/urls';
import {
  getSummarySectionsComments,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {
  getCommentsCYACaseInfoContents,
} from 'services/features/caseProgression/requestForReconsideration/requestForReviewCommentsService';
import {getClaimById} from 'modules/utilityService';
import {checkReviewAvailability, handleReviewSubmitError, submitReview} from './reconsiderationHandlers';
import {getRouteParam} from 'common/utils/routeParamUtils';

const checkAnswersViewPath = 'features/caseProgression/requestForReconsideration/check-answers';
const requestForReconsiderationCommentsCheckAnswersController = Router();

function renderView(res: Response, claim: Claim, claimId: string, lang: string) {
  const caseInfoContents = getCommentsCYACaseInfoContents(claimId, claim);
  const backLinkUrl = constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL);
  const summarySections = getSummarySectionsComments(claimId, claim, lang);
  const cancelUrl = REQUEST_FOR_RECONSIDERATION_CANCEL_URL
    .replace(':id', claimId)
    .replace(':propertyName', 'caseProgression');
  res.render(checkAnswersViewPath, {summarySections, caseInfoContents, backLinkUrl, cancelUrl});
}

requestForReconsiderationCommentsCheckAnswersController.get(REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, checkReviewAvailability,
  (  async (req: AppRequest, res: Response, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const lang = req.query.lang ? req.query.lang : req.cookies.lang;
      const claim = await getClaimById(claimId, req, true);

      renderView(res, claim, claimId, lang);
    } catch (error) {
      next(error);
    }
  })as RequestHandler);

requestForReconsiderationCommentsCheckAnswersController.post(REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, checkReviewAvailability, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    await submitReview(claimId, req);
    res.redirect(constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL));
  } catch (error) {
    handleReviewSubmitError(error, req, res, next);
  }
})as RequestHandler);

export default requestForReconsiderationCommentsCheckAnswersController;
