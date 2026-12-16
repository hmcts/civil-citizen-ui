import {NextFunction, RequestHandler, Response} from 'express';
import {AppRequest} from 'models/AppRequest';
import {getClaimById} from 'modules/utilityService';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {DASHBOARD_CLAIMANT_URL} from 'routes/features/dashboard/urls';
import {isCancelUnissuedClaimAvailable} from 'services/features/cancelUnissuedClaim/cancelUnissuedClaimService';
import {isEarlyClaimTerminationEnabled} from '../../app/auth/launchdarkly/launchDarklyClient';

export const cancelUnissuedClaimGuard = (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    if (!(await isEarlyClaimTerminationEnabled())) {
      return res.redirect(constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL));
    }
    const claim = await getClaimById(claimId, req, true);
    if (isCancelUnissuedClaimAvailable(claim)) {
      next();
    } else {
      res.redirect(constructResponseUrlWithIdParams(claimId, DASHBOARD_CLAIMANT_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler;
