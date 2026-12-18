import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {generateRedisKey, getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';

export const getMediationClaim = async (req: AppRequest, caseId: string = getRouteParam(req, 'id')): Promise<Claim> => {
  const redisKey = generateRedisKey(req);
  const claim = await getCaseDataFromStore(redisKey, true);
  if (claim.isClaimantIntentionPending()) {
    return claim;
  }
  return getResponseClaimById(req, caseId);
};
