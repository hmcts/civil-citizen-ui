import {
  DASHBOARD_CLAIMANT_URL, DASHBOARD_URL,
  DEFENDANT_SUMMARY_URL,
  REQUEST_FOR_RECONSIDERATION_CANCEL_URL,
} from 'routes/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {RequestHandler, Router} from 'express';
import {discardReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {getNameRequestForReconsideration} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {AppRequest} from 'models/AppRequest';
import {getLiveReviewClaim, validRevision} from './reconsiderationHandlers';
import {getRouteParam} from 'common/utils/routeParamUtils';

const cancelRequestForReconsiderationController = Router();

cancelRequestForReconsiderationController.get(REQUEST_FOR_RECONSIDERATION_CANCEL_URL, (async (req, res, next) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getLiveReviewClaim(claimId, req as AppRequest);
    if (!claim) return res.redirect(DASHBOARD_URL);
    const token = validRevision(req.query?.draftToken);
    if (token) {
      await discardReviewDraft(req, getNameRequestForReconsideration(claim), token);
    }

    if (claim.isClaimant()){
      res.redirect(constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL));
    } else {
      res.redirect(constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL));
    }
  } catch (error) {
    next(error);
  }
})as RequestHandler);

export default cancelRequestForReconsiderationController;
