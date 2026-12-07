import {isDraftClaimantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {DraftClaimManagerResult, DraftClaimResponse} from 'common/models/draft/draftClaim';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {Claim} from 'models/claim';
import {CCDClaim, CivilClaimResponse} from 'models/civilClaimResponse';
import {getCaseDataFromStore, getDraftClaimFromStore, saveDraftClaim} from '../draftStoreService';
import {
  createOrLoadDraftResponseInDraftStoreDb,
  deleteDraftResponseFromDb,
  getDraftResponseForCaseFromDb,
  updateDraftResponseInDb,
} from './claimantResponseDraftStoreDbService';

const claimFromPayload = (payload: Record<string, unknown> | undefined): Claim =>
  Object.assign(new Claim(), payload ?? {});

export const claimFromDraftResult = (raw: DraftClaimResponse): Claim => claimFromPayload(raw.payload);

const buildManagerResult = (raw: DraftClaimResponse, isNew?: boolean): DraftClaimManagerResult => {
  const claimResponse = new CivilClaimResponse();
  claimResponse.id = raw.draftId;
  claimResponse.case_data = raw.payload as unknown as CCDClaim;
  return {
    claimResponse,
    rawResponse: raw,
    isNew,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    expiresAt: raw.expiresAt,
  };
};

const buildManagerResultFromRedis = (stored: CivilClaimResponse): DraftClaimManagerResult => {
  const caseData = stored.case_data as unknown as Claim | undefined;
  const createdAt = caseData?.draftClaimCreatedAt
    ? new Date(caseData.draftClaimCreatedAt).toISOString()
    : '';
  return buildManagerResult({
    draftId: stored.id,
    payload: (stored.case_data ?? {}) as unknown as Record<string, unknown>,
    createdAt,
    updatedAt: '',
    expiresAt: '',
  });
};

const hasClaimantResponseProgress = (claim: Claim | undefined): boolean => {
  const response = claim?.claimantResponse as unknown as Record<string, unknown> | undefined;
  if (!response) {
    return false;
  }
  return Object.keys(response).some((key) => response[key] !== undefined && response[key] !== null);
};

const withCaseId = (claim: Claim, caseId: string): Claim => {
  const claimWithCaseId = Object.assign(new Claim(), claim);
  claimWithCaseId.id = caseId;
  return claimWithCaseId;
};

const requireUserId = (req: AppRequest): string => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[claimantResponseDraftStoreService] user id required');
  }
  return userId;
};

const requireCaseId = (caseId: string): void => {
  if (!/^\d+$/.test(caseId)) {
    throw new Error('[claimantResponseDraftStoreService] invalid caseId');
  }
};

const journeyRedisKey = (caseId: string, userId: string): string => `${caseId}${userId}`;

const readJourneyClaim = async (caseId: string, userId: string): Promise<Claim | undefined> => {
  const stored = await getDraftClaimFromStore(journeyRedisKey(caseId, userId), true);
  if (!stored?.case_data) {
    return undefined;
  }
  return claimFromPayload(stored.case_data as unknown as Record<string, unknown>);
};

/**
 * A claimant response already stored on the journey key (started before the flag)
 * stays on Redis. A journey cache with no claimant-response progress is not a draft.
 */
const redisDraftInProgress = async (caseId: string, userId: string): Promise<CivilClaimResponse | undefined> => {
  const stored = await getDraftClaimFromStore(journeyRedisKey(caseId, userId), true);
  if (!stored?.case_data) {
    return undefined;
  }
  const claim = claimFromPayload(stored.case_data as unknown as Record<string, unknown>);
  if (!hasClaimantResponseProgress(claim)) {
    return undefined;
  }
  return stored;
};

const continueRedisDraft = async (caseId: string, userId: string, stored: CivilClaimResponse, incoming: Claim): Promise<DraftClaimManagerResult> => {
  const redisKey = journeyRedisKey(caseId, userId);
  const current = claimFromPayload(stored.case_data as unknown as Record<string, unknown>);
  const claimToSave = hasClaimantResponseProgress(incoming) ? withCaseId(incoming, caseId) : withCaseId(current, caseId);
  await saveDraftClaim(redisKey, claimToSave, true, userId);
  const updated = await getDraftClaimFromStore(redisKey, true);
  return buildManagerResultFromRedis(updated);
};

export const getClaimantResponseDraft = async (
  req: AppRequest,
  caseId: string,
): Promise<DraftClaimManagerResult | null> => {
  requireCaseId(caseId);
  const userId = requireUserId(req);
  if (!(await isDraftClaimantResponseDatabaseEnabled())) {
    const stored = await getDraftClaimFromStore(journeyRedisKey(caseId, userId), true);
    if (!stored?.case_data) {
      return null;
    }
    return buildManagerResultFromRedis(stored);
  }
  const inProgress = await redisDraftInProgress(caseId, userId);
  if (inProgress) {
    return buildManagerResultFromRedis(inProgress);
  }
  const dbResult = await getDraftResponseForCaseFromDb(req, caseId);
  return dbResult ? buildManagerResult(dbResult.rawResponse) : null;
};

export const saveClaimantResponseDraft = async (
  req: AppRequest,
  caseId: string,
  claim: Claim,
): Promise<DraftClaimManagerResult> => {
  requireCaseId(caseId);
  const userId = requireUserId(req);
  if (!(await isDraftClaimantResponseDatabaseEnabled())) {
    const redisKey = journeyRedisKey(caseId, userId);
    await saveDraftClaim(redisKey, withCaseId(claim, caseId), true, userId);
    const stored = await getDraftClaimFromStore(redisKey, true);
    return buildManagerResultFromRedis(stored);
  }

  const inProgress = await redisDraftInProgress(caseId, userId);
  if (inProgress) {
    return continueRedisDraft(caseId, userId, inProgress, claim);
  }

  const claimToSave = withCaseId(claim, caseId);
  const existing = await getDraftResponseForCaseFromDb(req, caseId);
  if (existing) {
    const updated = await updateDraftResponseInDb(req, existing.rawResponse.draftId, claimToSave);
    return buildManagerResult(updated.rawResponse, false);
  }

  const created = await createOrLoadDraftResponseInDraftStoreDb(req, claimToSave);
  if (!created.isNew) {
    const updated = await updateDraftResponseInDb(req, created.rawResponse.draftId, claimToSave);
    return buildManagerResult(updated.rawResponse, false);
  }
  return buildManagerResult(created.rawResponse, true);
};

const stripClaimantResponseFromJourneyCache = async (caseId: string, userId: string): Promise<void> => {
  const redisClaim = await readJourneyClaim(caseId, userId);
  if (!redisClaim || !hasClaimantResponseProgress(redisClaim)) {
    return;
  }
  delete redisClaim.claimantResponse;
  await saveDraftClaim(journeyRedisKey(caseId, userId), redisClaim, true, userId);
};

export const deleteClaimantResponseDraft = async (req: AppRequest, caseId: string): Promise<void> => {
  if (!(await isDraftClaimantResponseDatabaseEnabled())) {
    return;
  }
  requireCaseId(caseId);
  const userId = requireUserId(req);
  const existing = await getDraftResponseForCaseFromDb(req, caseId);
  if (existing) {
    await deleteDraftResponseFromDb(req, existing.rawResponse.draftId);
  }
  await stripClaimantResponseFromJourneyCache(caseId, userId);
};

const isClaimantResponseJourney = (claim: Claim | undefined): boolean =>
  !!claim && !claim.isEmpty() && (claim.isClaimantIntentionPending() || claim.isAllFinalOrdersIssued());

export const readClaimantResponseClaim = async (
  req: AppRequest,
  redisKey: string,
  doNotThrow = false,
): Promise<Claim> => {
  const caseId = getRouteParam(req, 'id');
  if (await isDraftClaimantResponseDatabaseEnabled() && /^\d+$/.test(caseId)) {
    const draft = await getClaimantResponseDraft(req, caseId);
    const redisClaim = await getCaseDataFromStore(redisKey, draft ? true : doNotThrow);
    const redisIsAnotherJourney = !!redisClaim && !redisClaim.isEmpty() && !isClaimantResponseJourney(redisClaim);
    if (draft && !redisIsAnotherJourney) {
      return claimFromDraftResult(draft.rawResponse);
    }
    if (!draft && redisClaim && !redisIsAnotherJourney) {
      delete redisClaim.claimantResponse;
    }
    return redisClaim;
  }
  return getCaseDataFromStore(redisKey, doNotThrow);
};

export const persistClaimantResponseClaim = async (
  req: AppRequest | undefined,
  redisKey: string,
  claim: Claim,
  doNotThrow = false,
  userId?: string,
): Promise<void> => {
  const caseId = req ? getRouteParam(req, 'id') : '';
  if (
    req
    && isClaimantResponseJourney(claim)
    && await isDraftClaimantResponseDatabaseEnabled()
    && /^\d+$/.test(caseId)
  ) {
    await saveClaimantResponseDraft(req, caseId, claim);
    return;
  }
  if (userId) {
    await saveDraftClaim(redisKey, claim, doNotThrow, userId);
    return;
  }
  if (doNotThrow) {
    await saveDraftClaim(redisKey, claim, true);
    return;
  }
  await saveDraftClaim(redisKey, claim);
};
