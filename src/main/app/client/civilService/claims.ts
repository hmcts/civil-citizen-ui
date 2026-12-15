import {Claim} from 'common/models/claim';
import {AssertionError} from 'node:assert';
import type {AppRequest, AppSession} from 'common/models/AppRequest';
import {CivilClaimResponse} from 'common/models/civilClaimResponse';
import {CIVIL_SERVICE_CASES_URL} from '../civilServiceUrls';
import {plainToInstance} from 'class-transformer';
import {DashboardClaimantItem, DashboardDefendantItem} from 'models/dashboard/dashboardItem';
import type {
  DashboardClaimantResponse,
  DashboardDefendantResponse,
} from 'common/models/dashboard/dashboarddefendantresponse';
import {syncCaseReferenceCookie} from 'modules/cookie/caseReferenceCookie';
import {executeRequest, logCivilServiceFailure} from 'client/common/civilServiceRequest';
import {normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import type {ClassConstructor} from 'class-transformer/types/interfaces';
import {CivilServiceTransport, authenticatedPost} from './transport';
import {convertCaseToClaim} from './claimMapping';

function dashboardPage(value: unknown): string | number {
  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }
  // Keep the existing comma-separated format for repeated query parameters.
  if (Array.isArray(value) && value.every(item => typeof item === 'string')) {
    return value.join(',');
  }
  return 1;
}

async function getPaginatedDashboardClaims<T>(
  transport: CivilServiceTransport,
  role: 'claimant' | 'defendant',
  pageQueryKey: 'claimantPage' | 'defendantPage',
  itemClass: ClassConstructor<T>,
  req: AppRequest,
  onError: (submitterId: string | undefined, err: unknown) => string,
): Promise<{claims: T[]; totalPages: number}> {
  const submitterId = req.session?.user?.id;
  const currentPage = dashboardPage(req.query?.[pageQueryKey]);
  const response = await executeRequest(
    () => transport.client.get(`/cases/${role}/${submitterId}?page=${currentPage}`, transport.getConfig(req)),
    (err) => logCivilServiceFailure(onError(submitterId, err), err),
  );
  return {
    claims: plainToInstance(itemClass, response.data.claims as object[]),
    totalPages: response.data.totalPages,
  };
}

export async function getClaimsForClaimant(
  transport: CivilServiceTransport,
  req: AppRequest,
): Promise<DashboardClaimantResponse> {
  return getPaginatedDashboardClaims(
    transport,
    'claimant',
    'claimantPage',
    DashboardClaimantItem,
    req,
    (submitterId, err) => `Error when getting claims for claimant - submitterId - ${submitterId}, error - ${(err as Error).message}`,
  );
}

export async function getClaimsForDefendant(
  transport: CivilServiceTransport,
  req: AppRequest,
): Promise<DashboardDefendantResponse> {
  return getPaginatedDashboardClaims(
    transport,
    'defendant',
    'defendantPage',
    DashboardDefendantItem,
    req,
    (submitterId, err) => `Error when getting claims for defendant -submitterId - ${submitterId}, error - ${(err as Error).message}`,
  );
}

export async function retrieveByDefendantId(
  transport: CivilServiceTransport,
  req: AppRequest,
): Promise<CivilClaimResponse[]> {
  const response = await authenticatedPost<{cases: CivilClaimResponse[]}>(
    transport,
    CIVIL_SERVICE_CASES_URL,
    {match_all: {}},
    req,
    (err) => `Error when retrieving by defendant id - error - ${(err as Error).message} `,
  );
  return response.data.cases.map((claim: CivilClaimResponse) => {
    // Search results retain CCD party fields. Full claim retrieval translates them into CUI party details.
    const caseData = Object.assign(new Claim(), claim.case_data);
    return new CivilClaimResponse(claim.id, caseData);
  });
}

function getClaimDetailsRequestCache(req: AppRequest): Map<string, Promise<Claim>> {
  const requestWithLocals = req as AppRequest & { locals?: AppRequest['locals'] };
  const requestLocals = requestWithLocals.locals ?? (requestWithLocals.locals = {env: '', lang: ''});
  if (requestLocals.claimDetailsRequestCache) {
    return requestLocals.claimDetailsRequestCache;
  }

  const newCache = new Map<string, Promise<Claim>>();
  requestLocals.claimDetailsRequestCache = newCache;
  return newCache;
}

export async function retrieveClaimDetails(
  transport: CivilServiceTransport<'getUserCaseRoles'>,
  claimId: RouteParam,
  req: AppRequest,
): Promise<Claim> {
  const requestCache = getClaimDetailsRequestCache(req);
  const normalizedClaimId = normalizeRouteParam(claimId);
  const requestUserId = req.session?.user?.id ?? '';
  const cacheKey = `${normalizedClaimId}|${requestUserId}`;
  const cachedClaimDetailsPromise = requestCache.get(cacheKey);
  if (cachedClaimDetailsPromise !== undefined) {
    return cachedClaimDetailsPromise;
  }

  const claimDetailsPromise = retrieveClaimDetailsFromCivilService(transport, normalizedClaimId, req)
    .catch((error) => {
      requestCache.delete(cacheKey);
      throw error;
    });
  requestCache.set(cacheKey, claimDetailsPromise);
  return claimDetailsPromise;
}

async function retrieveClaimDetailsFromCivilService(
  transport: CivilServiceTransport<'getUserCaseRoles'>,
  normalizedClaimId: string,
  req: AppRequest,
): Promise<Claim> {
  const response = await executeRequest(
    () => transport.client.get(`/cases/${normalizedClaimId}`, transport.getConfig(req)),// nosonar
    (err) => logCivilServiceFailure(`Error when retrieving claim details for claim id - ${normalizedClaimId} `, err),
  );
  if (!response.data) {
    throw new AssertionError({message: 'Claim details not available!'});
  }
  const caseDetails: CivilClaimResponse = response.data;

  caseDetails.case_data.caseRole = await transport.getUserCaseRoles(normalizedClaimId, req);
  const caseId = caseDetails.id?.toString();
  if (caseId) {
    const session = req.session as AppSession | undefined;
    if (session) {
      session.caseReference = caseId;
      syncCaseReferenceCookie(req);
    }
  }
  return convertCaseToClaim(caseDetails);
}
