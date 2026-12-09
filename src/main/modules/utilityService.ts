import {AppRequest, AppSession} from 'models/AppRequest';
import config from 'config';
import {
  generateRedisKey,
  getCaseDataFromStore,
  saveDraftClaim,
  updateJourneyClaim,
} from 'modules/draft-store/draftStoreService';
import {TTLCategory} from 'modules/draft-store/ttlConfig';
import {CivilServiceClient} from '../app/client/civilServiceClient';
import {Claim} from 'common/models/claim';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {Request} from 'express';
import {RedisStore} from 'connect-redis';
import Redis from 'ioredis';
import {BusinessProcess} from 'models/businessProcess';
import {syncCaseReferenceCookie} from './cookie/caseReferenceCookie';
import {attachRedisClientLogging} from 'modules/draft-store/redisClientLogging';
import {getRouteParam, normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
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

async function refreshJourneyClaim(claimId: RouteParam, req: Request, useRedisKey: boolean, mode: 'dashboard' | 'refresh'): Promise<Claim> {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const userId = (req as AppRequest).session?.user?.id;
  const key = useRedisKey && normalizedClaimId !== userId ? generateRedisKey(req as AppRequest) : normalizedClaimId;
  const latest = await civilServiceClient.retrieveClaimDetails(normalizedClaimId, req as AppRequest);
  if (!latest) throw new Error('Case not found...');

  const result = await updateJourneyClaim(key, cached => {
    const merged = Object.assign(new Claim(), latest);
    merged.claimantResponse = cached?.claimantResponse ?? (mode === 'refresh' ? undefined : latest.claimantResponse);
    merged.generalApplication = cached?.generalApplication ?? (mode === 'refresh' ? undefined : latest.generalApplication);
    for (const field of ['requestForReviewClaimant', 'requestForReviewDefendant'] as const) {
      const draft = cached?.caseProgression?.[field];
      if (draft) {
        merged.caseProgression = Object.assign(new CaseProgression(), merged.caseProgression, {[field]: draft});
      }
    }
    return merged;
  }, mode === 'refresh');
  Object.assign(latest, result);
  syncCaseReference(req, latest);
  return latest;
}

export const getDashboardClaimById = (claimId: RouteParam, req: Request, useRedisKey = false): Promise<Claim> =>
  refreshJourneyClaim(claimId, req, useRedisKey, 'dashboard');

export const refreshDraftStoreClaimFrom = (req: Request, useRedisKey = false): Promise<Claim> =>
  refreshJourneyClaim(getRouteParam(req, 'id'), req, useRedisKey, 'refresh');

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
