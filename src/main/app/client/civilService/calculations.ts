import type {AppRequest} from 'common/models/AppRequest';
import {
  CIVIL_SERVICE_AGREED_RESPONSE_DEADLINE_DATE,
  CIVIL_SERVICE_CALCULATE_DEADLINE,
  CIVIL_SERVICE_COURT_DECISION,
  CIVIL_SERVICE_CLAIM_CALCULATE_INTEREST,
  CIVIL_SERVICE_CALCULATE_TOTAL_CLAIM_AMOUNT_URL,
} from '../civilServiceUrls';
import type {ClaimUpdate} from 'models/events/eventDto';
import type {RepaymentDecisionType} from 'models/claimantResponse/RepaymentDecisionType';
import type {CCDClaimantProposedPlan} from 'models/claimantResponse/ClaimantProposedPlan';
import {buildJsonOnlyConfig, executeRequest} from 'client/common/civilServiceRequest';
import {normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {CivilServiceTransport, authenticatedGet, authenticatedPost, logger} from './transport';

function getCalculateInterestRequestCache(req: AppRequest): Map<string, Promise<number>> {
  const requestWithLocals = req as AppRequest & { locals?: AppRequest['locals'] };
  const requestLocals = requestWithLocals.locals ?? (requestWithLocals.locals = {env: '', lang: ''});
  if (requestLocals.calculateInterestRequestCache) {
    return requestLocals.calculateInterestRequestCache;
  }

  const newCache = new Map<string, Promise<number>>();
  requestLocals.calculateInterestRequestCache = newCache;
  return newCache;
}

export async function calculateClaimInterest(
  claim: ClaimUpdate,
  calculate: () => Promise<number>,
  req?: AppRequest,
): Promise<number> {
  // Request-scoped dedup only: collapses duplicate calls within one HTTP request.
  // Does not persist across page loads or form submissions.
  if (req) {
    const requestCache = getCalculateInterestRequestCache(req);
    const cacheKey = JSON.stringify(claim);
    const cached = requestCache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }
    const promise = calculate()
      .catch((err) => {
        requestCache.delete(cacheKey);
        throw err;
      });
    requestCache.set(cacheKey, promise);
    return promise;
  }
  return calculate();
}

export async function calculateClaimInterestFromCivilService(
  transport: CivilServiceTransport,
  claim: ClaimUpdate,
): Promise<number> {
  logger.info('calculateClaimInterest');
  const response = await executeRequest(
    () => transport.client.post(CIVIL_SERVICE_CLAIM_CALCULATE_INTEREST, claim, buildJsonOnlyConfig()),
    'Error when calculating interest',
  );
  logger.info('Claim interest calculated');
  return response.data as number;
}

export async function calculateClaimTotalAmount(transport: CivilServiceTransport, claim: ClaimUpdate): Promise<number> {
  const response = await executeRequest(
    () => transport.client.post(CIVIL_SERVICE_CALCULATE_TOTAL_CLAIM_AMOUNT_URL, claim, buildJsonOnlyConfig()),
    'Error when calculating claim total amount',
  );
  return response.data as number;
}

export async function calculateExtendedResponseDeadline(
  transport: CivilServiceTransport,
  extendedDeadline: Date,
  plusDays: number,
  req: AppRequest,
): Promise<Date> {
  const response = await authenticatedPost(
    transport,
    CIVIL_SERVICE_CALCULATE_DEADLINE,
    {
      responseDate: extendedDeadline,
      plusDays: plusDays,
    },
    req,
    `Error when calculating extended response deadline - req.params.id - ${req.params.id}`,
  );
  return response.data as Date;
}

export async function getAgreedDeadlineResponseDate(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  req: AppRequest,
): Promise<Date> {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const response = await authenticatedGet<string | undefined>(
    transport,
    CIVIL_SERVICE_AGREED_RESPONSE_DEADLINE_DATE.replace(':claimId', normalizedClaimId),
    req,
    `Error when getting agreed deadline response date for claimId: ${normalizedClaimId}`,
  );
  if (response.data) {
    return new Date(response.data);
  }
}

export async function getCalculatedDecisionOnClaimantProposedRepaymentPlan(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  req: AppRequest,
  claimantProposedPlan: CCDClaimantProposedPlan,
): Promise<RepaymentDecisionType> {
  const response = await authenticatedPost(
    transport,
    CIVIL_SERVICE_COURT_DECISION.replace(':claimId', normalizeRouteParam(claimId)),
    claimantProposedPlan,
    req,
    'Error when getting calculated decision on claimant proposed repayment plan',
  );
  return response.data as unknown as RepaymentDecisionType;
}
