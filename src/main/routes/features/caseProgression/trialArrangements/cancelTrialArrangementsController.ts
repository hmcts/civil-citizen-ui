import {CANCEL_TRIAL_ARRANGEMENTS} from 'routes/features/caseProgression/urls';
import {DASHBOARD_CLAIMANT_URL, DEFENDANT_SUMMARY_URL} from 'routes/features/dashboard/urls';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {RequestHandler, Router} from 'express';
import {deleteDraftClaim} from 'modules/draft-store/draftStoreService';
import {getClaimById} from 'modules/utilityService';
import {CaseRole} from 'form/models/caseRoles';

const cancelTrialArrangementsController = Router();

cancelTrialArrangementsController.get([CANCEL_TRIAL_ARRANGEMENTS], (async (req, res, next) => {
  try {
    const claimId = req.params.id as string;
    const claim = await getClaimById(claimId, req,true);
    await deleteDraftClaim(req);

    if (claim.caseRole === CaseRole.CLAIMANT){
      res.redirect(constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL));
    } else {
      res.redirect(constructResponseUrlWithIdParams(claimId, DEFENDANT_SUMMARY_URL));
    }
  } catch (error) {
    next(error);
  }
})as RequestHandler);

export default cancelTrialArrangementsController;
