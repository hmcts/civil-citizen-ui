import {DASHBOARD_CLAIMANT_URL, DEFENDANT_SUMMARY_URL} from 'routes/features/dashboard/urls';
import {REQUEST_FOR_RECONSIDERATION_CANCEL_URL} from 'routes/features/caseProgression/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {RequestHandler, Router} from 'express';
import {
  deleteFieldDraftClaimFromStore, generateRedisKey,
} from 'modules/draft-store/draftStoreService';
import {getClaimById} from 'modules/utilityService';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const cancelRequestForReconsiderationController = Router();

cancelRequestForReconsiderationController.get(REQUEST_FOR_RECONSIDERATION_CANCEL_URL, (async (req, res, next) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const propertyName = getRouteParam(req, 'propertyName');
    const claim = await getClaimById(claimId, req,true);
    await deleteFieldDraftClaimFromStore(generateRedisKey(<AppRequest>req), claim, propertyName, (<AppRequest>req).session.user?.id);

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
