import {isDraftClaimDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {DraftClaimResponse, DraftClaimManagerResult} from 'common/models/draft/draftClaim';
import {Claim} from 'models/claim';
import {CCDClaim, CivilClaimResponse} from 'models/civilClaimResponse';
import {
  createOrLoadDraftClaimInDraftStoreDb,
  getActiveDraftFromDraftStoreDb,
  getDraftForCaseFromDraftStoreDb,
  updateDraftClaimInStore,
  applyPaymentRetentionInDraftStoreDb,
  deleteDraftClaimFromStore,
} from './draftStoreDbService';
import {
  getDraftClaimFromStore,
  saveDraftClaim,
  createDraftClaimInStoreWithExpiryTime,
  deleteDraftClaimFromStore as deleteDraftClaimFromRedis,
} from './draftStoreService';
import {getCachedDraft, deleteCachedDraft} from './draftClaimRedisCache';

// Per-request memo of the active draft fetched from civil-service, so guards, controllers and services
// handling the same HTTP request share one GET /dashboard/draft-claims/active call.
// Keyed on the request object, so nothing is shared between requests.
const activeDraftPerRequest = new WeakMap<object, Promise<DraftClaimResponse | null>>();

const getActiveDraftOncePerRequest = async (req: AppRequest): Promise<DraftClaimResponse | null> => {
  let pending = activeDraftPerRequest.get(req);
  if (!pending) {
    pending = getActiveDraftFromDraftStoreDb(req).then(dbResult => dbResult?.rawResponse ?? null);
    activeDraftPerRequest.set(req, pending);
    const fetched = pending;
    // Don't remember a failed lookup, so a later call in the same request can try again.
    fetched.catch(() => {
      if (activeDraftPerRequest.get(req) === fetched) {
        activeDraftPerRequest.delete(req);
      }
    });
  }
  const raw = await pending;
  return raw ? structuredClone(raw) : null;
};

const rememberActiveDraft = (req: AppRequest, raw: DraftClaimResponse): void => {
  // GET /active only returns drafts not yet linked to a case, so a draft with a caseId is no longer the active draft.
  activeDraftPerRequest.set(req, Promise.resolve(raw?.caseId ? null : structuredClone(raw)));
};

const forgetActiveDraft = (req: AppRequest): void => {
  activeDraftPerRequest.delete(req);
};

const buildManagerResult = (
  raw: DraftClaimResponse,
  isNew?: boolean,
): DraftClaimManagerResult => {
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

const buildManagerResultFromRedis = (
  stored: CivilClaimResponse,
  isNew?: boolean,
): DraftClaimManagerResult => {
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
  }, isNew);
};

const getRedisDraftIfExists = async (userId: string): Promise<CivilClaimResponse | null> => {
  const stored = await getDraftClaimFromStore(userId, true);
  return stored?.case_data ? stored : null;
};

const continueOnRedis = async (
  userId: string,
  claim?: Claim,
  isNew = false,
): Promise<DraftClaimManagerResult> => {
  if (claim) {
    await saveDraftClaim(userId, claim, true, userId);
  }
  const latest = await getDraftClaimFromStore(userId, true);
  return buildManagerResultFromRedis(latest, isNew);
};

export const getDraftClaim = async (req: AppRequest): Promise<DraftClaimManagerResult | null> => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[draftStoreManagerService] user Id required to fetch draft');
  }

  if (await isDraftClaimDatabaseEnabled()) {
    const redisDraft = await getRedisDraftIfExists(userId);
    if (redisDraft) {
      return buildManagerResultFromRedis(redisDraft);
    }

    const cached = await getCachedDraft(userId);
    if (cached && !cached.caseId) {
      return buildManagerResult(cached);
    }
    const activeDraft = await getActiveDraftOncePerRequest(req);
    if (!activeDraft) {
      return null;
    }
    return buildManagerResult(activeDraft);
  }

  const stored = await getDraftClaimFromStore(userId, true);
  if (!stored?.case_data) {
    return null;
  }
  return buildManagerResultFromRedis(stored);
};

export const getDraftClaimForCase = async (req: AppRequest, caseId: string): Promise<DraftClaimManagerResult | null> => {
  if (!(await isDraftClaimDatabaseEnabled())) {
    return null;
  }
  const dbResult = await getDraftForCaseFromDraftStoreDb(req, caseId);
  return dbResult ? buildManagerResult(dbResult.rawResponse) : null;
};

export const createOrLoadDraft = async (req: AppRequest, claim?: Claim): Promise<DraftClaimManagerResult> => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[draftStoreManagerService] user id required to create/load draft');
  }

  if (await isDraftClaimDatabaseEnabled()) {
    const redisDraft = await getRedisDraftIfExists(userId);
    if (redisDraft) {
      return continueOnRedis(userId, claim, false);
    }
    const dbResult = await createOrLoadDraftClaimInDraftStoreDb(req, claim);
    rememberActiveDraft(req, dbResult.rawResponse);
    return buildManagerResult(dbResult.rawResponse, dbResult.isNew);
  }

  const stored = await getDraftClaimFromStore(userId, true);
  const isNew = !stored?.case_data;
  if (isNew) {
    await createDraftClaimInStoreWithExpiryTime(userId);
  }
  return continueOnRedis(userId, claim, isNew);
};

export const updateDraftClaim = async (req: AppRequest, claim: Claim, draftId: string): Promise<DraftClaimManagerResult> => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[draftStoreManagerService] user id required to update draft');
  }
  if (!draftId) {
    throw new Error('[draftStoreManagerService] draft id required to update draft');
  }

  if (await isDraftClaimDatabaseEnabled()) {
    const redisDraft = await getRedisDraftIfExists(userId);
    if (redisDraft) {
      return continueOnRedis(userId, claim, false);
    }
    const dbResult = await updateDraftClaimInStore(req, draftId, claim);
    rememberActiveDraft(req, dbResult.rawResponse);
    return buildManagerResult(dbResult.rawResponse);
  }

  return continueOnRedis(userId, claim, false);
};

export const deleteDraftClaim = async (req: AppRequest, draftId: string): Promise<void> => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[draftStoreManagerService] user id required to delete draft');
  }

  if (await isDraftClaimDatabaseEnabled()) {
    const redisDraft = await getRedisDraftIfExists(userId);
    if (redisDraft) {
      await deleteDraftClaimFromRedis(userId);
      return;
    }
    await deleteDraftClaimFromStore(req, draftId);
    forgetActiveDraft(req);
    await deleteCachedDraft(userId);
    return;
  }

  await deleteDraftClaimFromRedis(userId);
};

export const applyPaymentRetention = async (
  req: AppRequest,
  draftId: string,
): Promise<DraftClaimManagerResult | null> => {
  const userId = req.session?.user?.id;
  if (!userId) {
    throw new Error('[draftStoreManagerService] user id required to apply payment retention');
  }
  if (!draftId) {
    throw new Error('[draftStoreManagerService] draft id required to apply payment retention');
  }

  if (!(await isDraftClaimDatabaseEnabled())) {
    return null;
  }

  const redisDraft = await getRedisDraftIfExists(userId);
  if (redisDraft) {
    return null;
  }

  const dbResult = await applyPaymentRetentionInDraftStoreDb(req, draftId);
  rememberActiveDraft(req, dbResult.rawResponse);
  await deleteCachedDraft(userId);
  return buildManagerResult(dbResult.rawResponse);
};
