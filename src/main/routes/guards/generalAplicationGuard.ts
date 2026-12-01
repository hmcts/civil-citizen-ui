import { NextFunction, Request, Response } from 'express';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {isGaForLipsEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {hasExistingGeneralApplications, offlineApplicationGuidanceUrl} from 'services/commons/generalApplicationHelper';
import {getDashboardUrlForParty} from 'services/features/generalApplication/generalApplicationService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {APPLICATION_TYPE_URL} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {getClaimById} from 'modules/utilityService';

const civilServiceClient = new CivilServiceClient(config.get<string>('services.civilService.url'));

export const isGAForLiPEnabled = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const claimId = getRouteParam(req, 'id');
  if (await isGaForLipsEnabled()) {
    await getClaimById(claimId, req, true);
    return next();
  }
  const claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
  if (hasExistingGeneralApplications(claim)) return next();
  const applicationTypeUrl = constructResponseUrlWithIdParams(claimId, APPLICATION_TYPE_URL);
  const isApplicationEntry = req.originalUrl.split('?')[0].replace(/\/$/, '') === applicationTypeUrl;
  res.redirect(isApplicationEntry ? constructResponseUrlWithIdParams(claimId, offlineApplicationGuidanceUrl) : getDashboardUrlForParty(claimId, claim));
};
