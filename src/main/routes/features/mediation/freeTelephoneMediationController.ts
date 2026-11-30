import {NextFunction, RequestHandler, Router} from 'express';
import {CITIZEN_FREE_TELEPHONE_MEDIATION_URL} from '../../urls';
import {getCaseDataFromStore, generateRedisKey} from 'modules/draft-store/draftStoreService';
import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';

const freeTelephoneMediationController = Router();
const citizenFreeTelephoneMediationViewPath = 'features/mediation/free-telephone-mediation';

freeTelephoneMediationController.get(CITIZEN_FREE_TELEPHONE_MEDIATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const caseId = getRouteParam(<AppRequest>req, 'id');
    const redisKey = generateRedisKey(<AppRequest>req);
    let civilClaim = await getCaseDataFromStore(redisKey);

    if (!civilClaim.isClaimantIntentionPending()) {
      civilClaim = await getResponseClaimById(<AppRequest>req, caseId);
    }

    res.render(citizenFreeTelephoneMediationViewPath,
      {isBusiness: isBusinessUser(civilClaim), pageTitle: 'PAGES.FREE_TELEPHONE_MEDIATION.PAGE_TITLE'},
    );
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

const isBusinessUser=(claim: Claim): boolean => {
  if(claim.isClaimant()){
    return claim.isClaimantBusiness();
  }
  return claim?.isBusiness();
};

export default freeTelephoneMediationController;
