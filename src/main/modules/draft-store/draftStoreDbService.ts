import axios, {AxiosResponse} from 'axios';
import config from 'config';
import {DraftClaimRequest, DraftClaimResponse} from 'common/models/draft/draftClaim';
import {Claim} from 'models/claim';
import {CCDClaim, CivilClaimResponse} from 'models/civilClaimResponse';
import {AppRequest} from 'common/models/AppRequest';
const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('draftStoreDbService');

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');

export const CIVIL_SERVICE_DRAFT_CLAIM_RETENTION_DAYS = 30;

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'number' || typeof error === 'boolean' || typeof error === 'bigint') {
    return error.toString();
  }
  return 'Unknown error';
};

const getHeaders = (req: AppRequest) => {
  const token = req?.session?.user?.accessToken;
  if (!token) {
    throw new Error('[draftStoreDbService] access token is required to communicate with API');
  }
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
};

const safeDraftId = /^[A-Za-z0-9_-]+$/;

const draftClaimUrl = (draftId: string): string => {
  const match = draftId.match(safeDraftId);
  if (!match) {
    throw new Error('[draftStoreDbService] invalid draftId');
  }
  return `/dashboard/draft-claims/${encodeURIComponent(match[0])}`;
};

const mapToCivilClaimResponse = (dbDraft: DraftClaimResponse): CivilClaimResponse => {
  const response = new CivilClaimResponse();
  response.id = dbDraft.draftId;
  response.case_data = dbDraft.payload as unknown as CCDClaim;
  return response;
};

const hasNoDraft = (response: AxiosResponse<DraftClaimResponse>) : boolean => {
  return response.status === 204 || !response.data;
};

const ensureDraftClaimTtl = (claim: Claim): void => {
  claim.draftClaimCacheTtlDays = CIVIL_SERVICE_DRAFT_CLAIM_RETENTION_DAYS;
};

const ccdCaseIdFromClaim = (claim: Claim): string | undefined => {
  if (claim?.id && /^\d+$/.test(String(claim.id))) {
    return String(claim.id);
  }
  return undefined;
};

const toDraftClaimRequest = (claim: Claim): DraftClaimRequest => {
  const caseId = ccdCaseIdFromClaim(claim);
  return caseId
    ? {caseId, payload: claim as unknown as Record<string, unknown>}
    : {payload: claim as unknown as Record<string, unknown>};
};

export const createOrLoadDraftClaimInDraftStoreDb = async (
  req: AppRequest,
  claim?: Claim,
): Promise<{ claimResponse: CivilClaimResponse; rawResponse: DraftClaimResponse; isNew: boolean}> => {
  const claimToSave = claim || new Claim();
  ensureDraftClaimTtl(claimToSave);
  const payload: DraftClaimRequest = toDraftClaimRequest(claimToSave);

  try {
    const response: AxiosResponse<DraftClaimResponse> = await axios.post<DraftClaimResponse>(
      '/dashboard/draft-claims',
      payload,
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
    const isNew = response.status === 201;
    if (isNew) {
      logger.info(`[draftStoreDbService] created draft ${response.data.draftId}`);
    }

    return {
      claimResponse: mapToCivilClaimResponse(response.data),
      rawResponse: response.data,
      isNew,
    };
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && err.response?.status === 409) {
      const existing = await getActiveDraftFromDraftStoreDb(req);
      if (existing) {
        return {...existing, isNew: false};
      }
    }
    logger.error(`[draftStoreDbService] failed to create/load draft in db: ${getErrorMessage(err)}`);
    throw err;
  }
};

export const getActiveDraftFromDraftStoreDb = async (req: AppRequest): Promise<{ claimResponse: CivilClaimResponse; rawResponse: DraftClaimResponse} | null> => {
  try {
    const response = await axios.get<DraftClaimResponse>(
      '/dashboard/draft-claims/active',
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
    if (hasNoDraft(response)) {
      return null;
    }
    return {
      claimResponse: mapToCivilClaimResponse(response.data),
      rawResponse: response.data,
    };
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      return null;
    }
    logger.error(`[draftStoreDbService] error fetching active draft from db: ${getErrorMessage(err)}`);
    throw err;
  }
};

export const getDraftForCaseFromDraftStoreDb = async (req: AppRequest, caseId: string): Promise<{ claimResponse: CivilClaimResponse; rawResponse: DraftClaimResponse} | null> => {
  if (!/^\d+$/.test(caseId)) {
    throw new Error('[draftStoreDbService] invalid caseId');
  }
  try {
    const response = await axios.get<DraftClaimResponse>(
      `/dashboard/draft-claims/case/${encodeURIComponent(caseId)}`,
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
    if (hasNoDraft(response)) {
      return null;
    }
    return {
      claimResponse: mapToCivilClaimResponse(response.data),
      rawResponse: response.data,
    };
  } catch (err: unknown) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      return null;
    }
    logger.error(`[draftStoreDbService] error fetching draft for case ${caseId} from db: ${getErrorMessage(err)}`);
    throw err;
  }
};

export const updateDraftClaimInStore = async (
  req: AppRequest,
  draftId: string,
  claim: Claim,
): Promise<{ claimResponse: CivilClaimResponse; rawResponse: DraftClaimResponse}> => {
  if (!draftId) {
    throw new Error('[draftStoreDbService] draftId is required for PUT update');
  }

  const url = draftClaimUrl(draftId);
  ensureDraftClaimTtl(claim);
  const payload = toDraftClaimRequest(claim);
  if (payload.caseId) {
    logger.info(`[draftStoreDbService] updating draft ${draftId} with CCD caseId=${payload.caseId}`);
  }

  try {
    const response = await axios.put<DraftClaimResponse>(
      url,
      payload,
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
    return {
      claimResponse: mapToCivilClaimResponse(response.data),
      rawResponse: response.data,
    };
  } catch (err: unknown) {
    logger.error(`[draftStoreDbService] failed to update draft ${draftId} in db: ${getErrorMessage(err)}`);
    throw err;
  }
};

export const applyPaymentRetentionInDraftStoreDb = async (
  req: AppRequest,
  draftId: string,
): Promise<{ claimResponse: CivilClaimResponse; rawResponse: DraftClaimResponse}> => {
  if (!draftId) {
    throw new Error('[draftStoreDbService] draftId is required for payment retention');
  }

  const url = `${draftClaimUrl(draftId)}/payment-retention`;
  try {
    const response: AxiosResponse<DraftClaimResponse> = await axios.put<DraftClaimResponse>(
      url,
      undefined,
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
    return {
      claimResponse: mapToCivilClaimResponse(response.data),
      rawResponse: response.data,
    };
  } catch (err: unknown) {
    logger.error(`[draftStoreDbService] failed to apply payment retention for ${draftId}: ${getErrorMessage(err)}`);
    throw err;
  }
};

export const deleteDraftClaimFromStore = async (req: AppRequest, draftId: string): Promise<void> => {
  if (!draftId) {
    throw new Error('[draftStoreDbService] draftId is required for deletion');
  }
  const url = draftClaimUrl(draftId);
  logger.info(`[draftStoreDbService] deleting draft ${draftId} from db`);

  try {
    await axios.delete(
      url,
      {baseURL: civilServiceApiBaseUrl, headers: getHeaders(req)},
    );
  } catch (err: unknown) {
    if (!axios.isAxiosError(err) || err.response?.status !== 404) {
      logger.error(`[draftStoreDbService] failed to delete ${draftId} from db: ${getErrorMessage(err)}`);
      throw err;
    }
  }
};
