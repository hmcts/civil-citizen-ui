import {isGeneralApplicationDraftDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {hasStoredGeneralApplication} from 'common/models/generalApplication/GeneralApplication';
import {Request} from 'express';
import {getRouteParam, isUsablePathSegment, normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {Claim} from 'models/claim';
import {getClaimById} from 'modules/utilityService';
import {TTLCategory} from 'modules/draft-store/ttlConfig';
import {getCaseDataFromStore, getDraftClaimFromStore, saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {loadDurableGeneralApplication, syncGeneralApplicationDraft} from './generalApplicationDraftSync';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('generalApplicationDraftManagerService');

const claimWithoutGeneralApplication = (claim: Claim): Claim => {
  const claimForCache = new Claim();
  Object.assign(claimForCache, claim);
  delete claimForCache.generalApplication;
  return claimForCache;
};

const attachDurableApplication = async (req: AppRequest, caseId: string, claim: Claim): Promise<Claim> => {
  if (hasStoredGeneralApplication(claim.generalApplication) || !isUsablePathSegment(caseId)) {
    return claim;
  }
  const durableApplication = await loadDurableGeneralApplication(req, caseId);
  if (durableApplication) {
    claim.generalApplication = durableApplication;
  }
  return claim;
};

export const getClaimForGeneralApplication = async (
  claimId: RouteParam,
  req: Request,
  useRedisKey = false,
): Promise<Claim> => {
  const appRequest = req as AppRequest;
  const claim = await getClaimById(claimId, appRequest, useRedisKey);
  return attachDurableApplication(appRequest, normalizeRouteParam(claimId), claim);
};

export const getStoredGeneralApplicationClaim = async (req: AppRequest, redisKey: string): Promise<Claim> => {
  const claim = await getCaseDataFromStore(redisKey, true);
  return attachDurableApplication(req, getRouteParam(req, 'id'), claim);
};

export const saveGeneralApplicationClaim = async (
  req: AppRequest,
  redisKey: string,
  claim: Claim,
  doNotThrowError = false,
  userId?: string,
  ttlCategory: TTLCategory = TTLCategory.DRAFT_CLAIM,
): Promise<void> => {
  const storedClaim = await getDraftClaimFromStore(redisKey, true);
  const storedApplication = (storedClaim?.case_data as Claim | undefined)?.generalApplication;
  const databaseDraft = hasStoredGeneralApplication(claim?.generalApplication)
    && !hasStoredGeneralApplication(storedApplication)
    && await isGeneralApplicationDraftDatabaseEnabled();
  if (!databaseDraft) {
    await saveDraftClaim(redisKey, claim, doNotThrowError, userId, ttlCategory);
    return;
  }

  const caseId = getRouteParam(req, 'id');
  try {
    await syncGeneralApplicationDraft(req, caseId, claim);
  } catch (error) {
    logger.error(`General application draft was kept in Redis because the database write failed for ${redisKey}: ${(error as Error).message}`);
    await saveDraftClaim(redisKey, claim, doNotThrowError, userId, ttlCategory);
    throw error;
  }
};

export const saveGeneralApplicationCaseCache = async (
  req: AppRequest,
  redisKey: string,
  claim: Claim,
  doNotThrowError = false,
  userId?: string,
  ttlCategory: TTLCategory = TTLCategory.DRAFT_CLAIM,
): Promise<void> => {
  const storedClaim = await getDraftClaimFromStore(redisKey, true);
  const storedApplication = (storedClaim?.case_data as Claim | undefined)?.generalApplication;
  const claimForCache = hasStoredGeneralApplication(storedApplication)
    ? claim
    : claimWithoutGeneralApplication(claim);
  await saveDraftClaim(redisKey, claimForCache, doNotThrowError, userId, ttlCategory);
};
