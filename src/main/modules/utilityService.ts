import {AppRequest, AppSession} from 'models/AppRequest';
import config from 'config';
import {
  deleteDraftClaimFromStore,
  generateRedisKey,
  getCaseDataFromStore,
  getDraftClaimFromStore,
  saveDraftClaim,
} from 'modules/draft-store/draftStoreService';
import {TTLCategory} from 'modules/draft-store/ttlConfig';
import {CivilServiceClient} from '../app/client/civilServiceClient';
import {Claim} from 'common/models/claim';
import {Request} from 'express';
import {RedisStore} from 'connect-redis';
import Redis from 'ioredis';
import {BusinessProcess} from 'models/businessProcess';
import {syncCaseReferenceCookie} from './cookie/caseReferenceCookie';
import {attachRedisClientLogging} from 'modules/draft-store/redisClientLogging';
import {getRouteParam, normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {isDraftClaimantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {
  claimFromDraftResult,
  getClaimantResponseDraft,
} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('ccjCheckAnswersService');

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

const syncCaseReference = (req: Request, claim?: Claim): void => {
  const appRequest = req as AppRequest;
  const session = appRequest.session as AppSession | undefined;

  if (!session) {
    return;
  }

  if (claim?.id) {
    session.caseReference = claim.id;
  } else {
    delete session.caseReference;
  }

  syncCaseReferenceCookie(appRequest);
};

const journeyCacheWithoutDraftResponse = (claim: Claim, stripResponse: boolean): Claim => {
  if (!stripResponse) {
    return claim;
  }
  const cached = Object.assign(new Claim(), claim);
  delete cached.claimantResponse;
  return cached;
};

/**
 * Gets the claim from draft store and if not existing, then gets it from ccd.
 * @param claimId
 * @param req
 * @param useRedisKey
 * @returns claim
 */
export const getClaimById = async (claimId: RouteParam, req: Request, useRedisKey = false): Promise<Claim> => {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const userId = (<AppRequest>req)?.session?.user?.id;
  if (useRedisKey && normalizedClaimId === userId) {
    logger.error(`getClaimById: claimId and userId are identical (${normalizedClaimId}), which may lead to incorrect redis key generation.`);
  }
  const redisKey = useRedisKey && normalizedClaimId !== userId ? generateRedisKey(<AppRequest>req) : normalizedClaimId;
  logger.info(`getClaimById: userId: ${userId} claimId: ${normalizedClaimId} redisKey: ${redisKey} useRedisKey: ${useRedisKey}`);
  let claim: Claim = await getCaseDataFromStore(redisKey, true);

  if (claim.isEmpty() && redisKey !== userId) {
    logger.info(`Claim not found in draft store, fetching from civil service: claimId: ${normalizedClaimId}`);
    claim = await civilServiceClient.retrieveClaimDetails(normalizedClaimId, <AppRequest>req);
    if (claim) {
      logger.info(`Claim found in civil service, saving to draft store: claimId: ${normalizedClaimId}`);
      await saveDraftClaim(redisKey, claim, true, userId, TTLCategory.JOURNEY_CACHE);
    } else {
      logger.error(`Case not found in civil service for claimId: ${normalizedClaimId}`);
      throw new Error('Case not found...');
    }
  }
  syncCaseReference(req, claim);
  return claim;
};

/**
 * Claimant-response pages use the database draft when one exists.
 * A read with no draft does not create one. With the flag on, a missing draft
 * keeps the civil-service claimant response and drops any journey-cache copy.
 */
export const getClaimantResponseClaimById = async (claimId: RouteParam, req: Request, useRedisKey = false): Promise<Claim> => {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const claim = await getClaimById(claimId, req, useRedisKey);
  if (await isDraftClaimantResponseDatabaseEnabled() && /^\d+$/.test(normalizedClaimId)) {
    const draft = await getClaimantResponseDraft(<AppRequest>req, normalizedClaimId);
    if (draft) {
      claim.claimantResponse = claimFromDraftResult(draft.rawResponse).claimantResponse;
    } else {
      const ccdClaim = await civilServiceClient.retrieveClaimDetails(normalizedClaimId, <AppRequest>req);
      claim.claimantResponse = ccdClaim?.claimantResponse;
    }
  }
  syncCaseReference(req, claim);
  return claim;
};

/**
 * Loads claim for dashboard: cache-aware read via getClaimById, then syncs latest civil-service
 * state (request-scoped memoisation avoids duplicate calls when cache was cold). Applies the
 * durable claimant response when one exists and drops it from the journey cache. An unmigrated
 * Redis draft stays in the cache. generalApplication is preserved from Redis.
 */
export const getDashboardClaimById = async (claimId: RouteParam, req: Request, useRedisKey = false): Promise<Claim> => {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const userId = (<AppRequest>req)?.session?.user?.id;
  const redisKey = useRedisKey && normalizedClaimId !== userId ? generateRedisKey(<AppRequest>req) : normalizedClaimId;
  const cachedClaim = await getClaimById(claimId, req, useRedisKey);
  const latestClaim = await civilServiceClient.retrieveClaimDetails(normalizedClaimId, <AppRequest>req);

  if (!latestClaim) {
    throw new Error('Case not found...');
  }

  latestClaim.generalApplication = cachedClaim.generalApplication ?? latestClaim.generalApplication;
  let draftResponseApplied = false;
  if (await isDraftClaimantResponseDatabaseEnabled() && /^\d+$/.test(normalizedClaimId)) {
    const draft = await getClaimantResponseDraft(<AppRequest>req, normalizedClaimId);
    if (draft) {
      latestClaim.claimantResponse = claimFromDraftResult(draft.rawResponse).claimantResponse;
      draftResponseApplied = draft.fromRedis !== true;
    }
  } else {
    latestClaim.claimantResponse = cachedClaim.claimantResponse ?? latestClaim.claimantResponse;
  }
  await saveDraftClaim(
    redisKey,
    journeyCacheWithoutDraftResponse(latestClaim, draftResponseApplied),
    true,
    userId,
    TTLCategory.JOURNEY_CACHE,
  );
  syncCaseReference(req, latestClaim);
  return latestClaim;
};

export const refreshDraftStoreClaimFrom = async (req: Request, useRedisKey = false): Promise<Claim> => {
  const claimId = getRouteParam(req, 'id');
  const userId = (<AppRequest>req)?.session?.user?.id;
  const redisKey = useRedisKey && claimId !== userId ? generateRedisKey(<AppRequest>req) : claimId;
  const oldClaim = await getDraftClaimFromStore(redisKey, true);
  const claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
  if (claim) {
    logger.info(`Refreshing claim from draft store: userId: ${userId} redisKey: ${redisKey} claimId: ${claimId}`);
    claim.generalApplication = oldClaim?.case_data?.generalApplication;
    let draftResponseApplied = false;
    if (await isDraftClaimantResponseDatabaseEnabled() && /^\d+$/.test(claimId)) {
      const draft = await getClaimantResponseDraft(<AppRequest>req, claimId);
      if (draft) {
        claim.claimantResponse = claimFromDraftResult(draft.rawResponse).claimantResponse;
        draftResponseApplied = draft.fromRedis !== true;
      }
    } else {
      // An expired cache must not erase the response restored from CCD.
      claim.claimantResponse = oldClaim?.case_data?.claimantResponse ?? claim.claimantResponse;
    }
    logger.info(`Setting claimant response: userId: ${userId} redisKey: ${redisKey}`);
    await deleteDraftClaimFromStore(redisKey);
    await saveDraftClaim(
      redisKey,
      journeyCacheWithoutDraftResponse(claim, draftResponseApplied),
      true,
      userId,
      TTLCategory.JOURNEY_CACHE,
    );
  } else {
    logger.error(`No claim found in draft store for : userId: ${userId} redisKey: ${redisKey} claimId: ${claimId}`);
    throw new Error('Case not found...');
  }
  syncCaseReference(req, claim);
  return claim;
};

/**
 * Gets the claims latest business process from civil service
 * @param claimId, req
 * @returns businessProcess
 */
export const getClaimBusinessProcess = async (claimId: string, req: Request): Promise<BusinessProcess> => {
  const claim: Claim = await civilServiceClient.retrieveClaimDetails(normalizeRouteParam(claimId), <AppRequest>req);
  if (claim) {
    return Object.assign(new BusinessProcess(), claim.businessProcess);
  } else {
    throw new Error('Case not found...');
  }
};

export const getRedisStoreForSession = () => {
  const protocol = config.get('services.draftStore.redis.tls') ? 'rediss://' : 'redis://';
  const connectionString = `${protocol}:${config.get('services.draftStore.redis.key')}@${config.get('services.session.redis.host')}:${config.get('services.session.redis.port')}`;
  const client = new Redis(connectionString);
  attachRedisClientLogging(client, 'Session store');
  return new RedisStore({
    client,
    prefix: 'citizen-ui-session:',
    ttl: 86400, //prune expired entries every 24h
  });
};
