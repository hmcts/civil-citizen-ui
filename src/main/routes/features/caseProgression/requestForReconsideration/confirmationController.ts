import {NextFunction, RequestHandler, Router} from 'express';
import {
  DASHBOARD_CLAIMANT_URL, DASHBOARD_URL,
  DEFENDANT_SUMMARY_URL,
  REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL,
} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {CaseRole} from 'form/models/caseRoles';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getReviewConfirmationViewData} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {AcceptedReview, isAcceptedReview, ReviewSubmission} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';
import {getReviewOrder} from 'services/features/caseProgression/requestForReconsideration/reviewOrder';
import {getLiveReviewClaim, validRevision} from './reconsiderationHandlers';

const requestForReconsiderationConfirmationViewPath = 'features/caseProgression/requestForReconsideration/confirmation.njk';
const requestForReconsiderationConfirmationController = Router();

requestForReconsiderationConfirmationController.get(REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getLiveReviewClaim(claimId, req as AppRequest);
    if (!claim) return res.redirect(DASHBOARD_URL);
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const dashboardUrl = claim.caseRole === CaseRole.CLAIMANT
      ? constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL)
      : constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL);
    let accepted: AcceptedReview;
    const revision = validRevision(req.query.reviewRevision);
    if (req.query.reviewRevision !== undefined) {
      const receipt = revision ? await new ReviewSubmission(req, revision).status(claim, getReviewOrder(claim)) : undefined;
      if (!isAcceptedReview(receipt) || receipt.acceptedJourney !== 'request') return res.redirect(dashboardUrl);
      accepted = receipt;
    }
    res.render(requestForReconsiderationConfirmationViewPath, {
      ...getReviewConfirmationViewData(claimId, claim, lang, dashboardUrl, accepted),
      ...(revision && {languageToggleQuery: 'reviewRevision=' + revision}),
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default requestForReconsiderationConfirmationController;
