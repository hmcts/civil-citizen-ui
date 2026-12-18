import {NextFunction, RequestHandler, Response} from 'express';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {MEDIATION_CLAIMANT_PHONE_URL} from 'routes/urls';
import {AppRequest} from 'common/models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {getMediationClaim} from 'services/features/response/mediation/mediationClaimService';

export const mediationClaimantPhoneRedirectionGuard = (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getMediationClaim(req, claimId);
    if (req.method === 'GET' && claim?.applicant1?.partyPhone === undefined && claim?.isClaimant()) {
      res.redirect(constructResponseUrlWithIdParams(claimId, MEDIATION_CLAIMANT_PHONE_URL));
    } else {
      next();
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler;
