import {AppRequest} from 'models/AppRequest';
import {getFeePaymentRedirectInformation, getFeePaymentStatus} from 'services/features/feePayment/feePaymentService';
import {FeeType} from 'form/models/helpWithFees/feeType';
import {Claim} from 'models/claim';
import {generateRedisKey, getCaseDataFromStore, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {PaymentInformation} from 'models/feePayment/paymentInformation';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {HEARING_FEE_APPLY_HELP_FEE_SELECTION, HEARING_FEE_PAYMENT_CONFIRMATION_URL} from 'routes/urls';
import {saveUserId} from 'modules/draft-store/paymentSessionStoreService';
import {getDashboardClaimById} from 'modules/utilityService';
import {getRouteParam, isUsablePathSegment} from 'common/utils/routeParamUtils';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('PaymentServiceUtils');

const success = 'Success';
const failed = 'Failed';

export async function updateHearingFeeDraft(req: AppRequest, update: (claim: Partial<Claim>) => void) {
  await updateJourneyClaim(generateRedisKey(req), current => {
    if (!current) throw new Error('Case not found...');
    update(current);
    return current;
  });
}

export function savePaymentInformation(req: AppRequest, paymentInformation: PaymentInformation) {
  return updateHearingFeeDraft(req, claim => {
    const hearing = {...claim.caseProgression?.hearing, paymentInformation};
    claim.caseProgression = {...claim.caseProgression, hearing};
  });
}

export const getRedirectUrlCommon = async (claimId: string, req: AppRequest): Promise<string> => {
  logger.info(`getRedirectUrlCommon called with claimId: ${claimId}`);
  const redisClaimId = generateRedisKey(req);
  let redirectUrl;
  let paymentRedirectInformation: PaymentInformation;
  const claim = await getCaseDataFromStore(redisClaimId);
  const storedPaymentInformation = claim.caseProgression?.hearing?.paymentInformation;
  paymentRedirectInformation = isUsablePathSegment(storedPaymentInformation?.paymentReference)
    ? storedPaymentInformation
    : await getRedirectInformation(req);
  logger.info(`Payment redirect information retrieved for claimId: ${claimId}`);

  if (!paymentRedirectInformation) {
    redirectUrl = constructResponseUrlWithIdParams(claimId, HEARING_FEE_APPLY_HELP_FEE_SELECTION);
  } else {
    logger.info('redis key before saving the hearing payment ' + redisClaimId);
    await savePaymentInformation(req, paymentRedirectInformation);
    await saveUserId(claimId, FeeType.HEARING, req.session.user.id);

    if (!isUsablePathSegment(paymentRedirectInformation.paymentReference)) {
      redirectUrl = paymentRedirectInformation.nextUrl;
    } else {
      const paymentStatus = await getFeePaymentStatus(claimId, paymentRedirectInformation.paymentReference, FeeType.HEARING, req);
      logger.info(`Existing hearing payment status for claim id ${claimId}: ${paymentStatus?.status}`);

      if (paymentStatus?.status === success) {
        redirectUrl = constructResponseUrlWithIdParams(claimId, HEARING_FEE_PAYMENT_CONFIRMATION_URL);
      } else if (paymentStatus?.status === failed) {
        paymentRedirectInformation = await getRedirectInformation(req);
        await savePaymentInformation(req, paymentRedirectInformation);
        logger.info(`New payment information requested after failed payment for claim id ${claimId}`);
        redirectUrl = paymentRedirectInformation ? paymentRedirectInformation.nextUrl : constructResponseUrlWithIdParams(claimId, HEARING_FEE_APPLY_HELP_FEE_SELECTION);
      } else {
        redirectUrl = paymentRedirectInformation.nextUrl;
      }
    }
  }
  logger.info(`getRedirectUrlCommon completed for claimId: ${claimId}`);
  return redirectUrl;
};

async function getRedirectInformation(req: AppRequest) {
  const claimId = getRouteParam(req, 'id');
  logger.info(`getRedirectInformation called for claimId: ${claimId}`);
  try {
    const redirectInformation = await getFeePaymentRedirectInformation(claimId, FeeType.HEARING, req);
    return redirectInformation;
  } catch (error) {
    logger.error(`Error fetching redirect information for claimId: ${claimId}`, error);
    const key = generateRedisKey(req);
    const marked = await updateJourneyClaim(key, current => current && {...current, paymentSyncError: true});
    if (!marked) {
      // The cache can expire while the payment service is responding.
      const live = await getDashboardClaimById(claimId, req, true);
      await updateJourneyClaim(key, current => ({...(current ?? live), paymentSyncError: true}));
    }
    return null;
  }
}
