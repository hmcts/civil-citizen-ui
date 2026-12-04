import {AppRequest} from 'common/models/AppRequest';
import {persistClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {Claim} from 'models/claim';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('claimantPhoneAsService');

export const clearClaimantSuggestion = async (redisKey: string, claim: Claim, req?: AppRequest): Promise<Claim> => {
  try {
    claim.claimantResponse.suggestedPaymentIntention = null;
    claim.claimantResponse.courtProposedPlan = null;
    claim.claimantResponse.courtProposedDate = null;
    await persistClaimantResponseClaim(req, redisKey, claim, true);
    return claim;
  } catch (error) {
    logger.error(error);
    throw error;
  }
};
