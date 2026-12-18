import {Claim} from 'common/models/claim';
import type {AxiosError} from 'axios';
import type {AppRequest} from 'common/models/AppRequest';
import type {CivilClaimResponse} from 'common/models/civilClaimResponse';
import {
  ASSIGN_CLAIM_TO_DEFENDANT,
  CIVIL_SERVICE_CHECK_DEFENDENT_LINKED_URL,
  CIVIL_SERVICE_USER_CASE_ROLE,
  CIVIL_SERVICE_VALIDATE_OCMC_PIN_URL,
  CIVIL_SERVICE_VALIDATE_PIN_URL,
} from '../civilServiceUrls';
import {CaseRole} from 'form/models/caseRoles';
import {
  buildAuthorizationOnlyConfig,
  buildJsonOnlyConfig,
  executeRequest,
  logCivilServiceFailure,
  reportCivilServiceFailure,
} from 'client/common/civilServiceRequest';
import {normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {getUserCaseRolesFromSession, storeUserCaseRolesInSession} from 'client/cache/userCaseRolesSessionCache';
import {CivilServiceTransport, logger} from './transport';
import {convertCaseToClaim} from './claimMapping';

export async function verifyPin(
  transport: CivilServiceTransport,
  req: AppRequest,
  pin: string,
  caseReference: string,
): Promise<Claim> {
  const response = await executeRequest(
    () => transport.client.post(
      CIVIL_SERVICE_VALIDATE_PIN_URL.replace(':caseReference', caseReference),//nosonar
      {pin: pin},
      buildJsonOnlyConfig(),
    ),// nosonar
    (err) => {
      const status = (err as AxiosError).response?.status;
      logCivilServiceFailure(
        `Pin verification failed for case reference ${caseReference}`,
        err,
        status === 400 ? 'warn' : 'error',
      );
    },
  );
  if (!response.data) {
    return new Claim();
  }
  const caseDetails: CivilClaimResponse = response.data;
  return convertCaseToClaim(caseDetails);
}

export async function verifyOcmcPin(transport: CivilServiceTransport, pin: string, caseReference: string): Promise<string> {
  const response = await executeRequest(
    () => transport.client.post(
      CIVIL_SERVICE_VALIDATE_OCMC_PIN_URL.replace(':caseReference', caseReference),//nosonar
      {pin: pin},
      buildJsonOnlyConfig(),
    ),// no-sonar
    `Error when verifying OCMC pin -caseReference - ${caseReference}`,
  );
  if (!response.data) {
    return null;
  }
  return response.data as string;
}

export async function isDefendantLinked(transport: CivilServiceTransport, caseReference: string): Promise<boolean> {
  try {
    const response = await transport.client.get(
      CIVIL_SERVICE_CHECK_DEFENDENT_LINKED_URL.replace(':caseReference', caseReference),//nosonar
      buildJsonOnlyConfig(),
    );// no-sonar
    if (!response.data) {
      return false;
    }
    return response.data as boolean;
  } catch (err: unknown) {
    const axiosError = err as AxiosError;
    if (axiosError.response?.status === 404) {
      logger.info(`Claim ${caseReference} not found or not linked, returning false`);
      return false;
    }
    reportCivilServiceFailure(`Error when checking a claim ${caseReference} is linked to a defendant,caseReference - ${caseReference}`, err);
    throw err;
  }
}

export async function assignDefendantToClaim(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  req: AppRequest,
  pin: string,
): Promise<void> {
  const normalizedClaimId = normalizeRouteParam(claimId);
  await executeRequest(
    () => transport.client.post(
      ASSIGN_CLAIM_TO_DEFENDANT.replace(':claimId', normalizedClaimId),
      { pin: pin },
      buildAuthorizationOnlyConfig(req),
    ), // nosonar
    `Error when assigning defendant to claim ${normalizedClaimId}`,
  );
}

function getUserCaseRolesRequestCache(req: AppRequest): Map<string, Promise<CaseRole | undefined>> {
  const requestWithLocals = req as AppRequest & { locals?: AppRequest['locals'] };
  const requestLocals = requestWithLocals.locals ?? (requestWithLocals.locals = {env: '', lang: ''});
  if (requestLocals.userCaseRolesRequestCache) {
    return requestLocals.userCaseRolesRequestCache;
  }

  const newCache = new Map<string, Promise<CaseRole | undefined>>();
  requestLocals.userCaseRolesRequestCache = newCache;
  return newCache;
}

export async function getUserCaseRoles(transport: CivilServiceTransport, claimId: RouteParam, req: AppRequest) {
  const requestCache = getUserCaseRolesRequestCache(req);
  const normalizedClaimId = normalizeRouteParam(claimId);
  const requestUserId = req.session?.user?.id ?? '';
  const cacheKey = `${normalizedClaimId}|${requestUserId}`;
  const cachedCaseRolePromise = requestCache.get(cacheKey);
  if (cachedCaseRolePromise !== undefined) {
    return cachedCaseRolePromise;
  }

  const userCaseRolePromise = resolveUserCaseRoles(transport, normalizedClaimId, req)
    .catch((error) => {
      requestCache.delete(cacheKey);
      throw error;
    });
  requestCache.set(cacheKey, userCaseRolePromise);
  return userCaseRolePromise;
}

async function resolveUserCaseRoles(
  transport: CivilServiceTransport,
  normalizedClaimId: string,
  req: AppRequest,
): Promise<CaseRole | undefined> {
  const sessionCacheResult = await getUserCaseRolesFromSession(req, normalizedClaimId);
  if (sessionCacheResult.hit) {
    return sessionCacheResult.role;
  }

  const role = await getUserCaseRolesFromCivilService(transport, normalizedClaimId, req);
  await storeUserCaseRolesInSession(req, normalizedClaimId, role);
  return role;
}

async function getUserCaseRolesFromCivilService(
  transport: CivilServiceTransport,
  normalizedClaimId: string,
  req: AppRequest,
): Promise<CaseRole | undefined> {
  const userCaseRolesUrl = (new URL(`${transport.client.defaults.baseURL}${CIVIL_SERVICE_USER_CASE_ROLE.replace(':claimId', normalizedClaimId)}`));
  const response = await executeRequest(
    () => transport.client.get(userCaseRolesUrl.toString(), buildAuthorizationOnlyConfig(req)),
    'Error when getting user case roles',
  );
  const responseRoles = response.data as string[];
  return responseRoles
    .map(role => Object.values(CaseRole).find(enumValue => enumValue === role))
    .at(0);
}
