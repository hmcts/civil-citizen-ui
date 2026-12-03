import {isGeneralApplicationDraftDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {getRouteParam, isUsablePathSegment} from 'common/utils/routeParamUtils';
import {GeneralApplication, hasStoredGeneralApplication, toGeneralApplication} from 'common/models/generalApplication/GeneralApplication';
import {GaResponse} from 'common/models/generalApplication/response/gaResponse';
import {GaHelpWithFees} from 'models/generalApplication/gaHelpWithFees';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {Claim} from 'models/claim';
import {
  deleteApplicationDraftForCase,
  deleteApplicationDraftsForUser,
  deleteResponseDraftForApplication,
  GeneralApplicationDraftPayload,
  getGeneralApplicationDraftsForCase,
  getGeneralApplicationResponseDraft,
  saveGeneralApplicationDraft,
  updateGeneralApplicationDraft,
} from './generalApplicationDraftDbService';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('generalApplicationDraftSync');

export const applicationIdFromRedisKey = (redisKey: string, userId?: string): string | undefined => {
  if (!userId || !redisKey?.endsWith(userId) || redisKey.length <= userId.length) {
    return undefined;
  }
  const applicationId = redisKey.slice(0, redisKey.length - userId.length);
  return isUsablePathSegment(applicationId) ? applicationId : undefined;
};

const databaseEnabled = async (): Promise<boolean> =>
  Boolean(await isGeneralApplicationDraftDatabaseEnabled());

const resolveApplicationId = (req: AppRequest, applicationId?: string): string =>
  isUsablePathSegment(applicationId) ? applicationId.trim() : getRouteParam(req, 'appId');

export const syncGeneralApplicationDraft = async (
  req: AppRequest,
  caseId: string,
  claim: Claim,
): Promise<void> => {
  if (!hasStoredGeneralApplication(claim?.generalApplication) || !(await databaseEnabled())) {
    return;
  }
  if (!isUsablePathSegment(caseId)) {
    throw new Error('General application draft was not saved because the case id is missing');
  }
  await saveGeneralApplicationDraft(req, caseId, undefined, {
    generalApplication: claim.generalApplication as unknown as Record<string, unknown>,
  });
};

export const loadDurableGeneralApplication = async (
  req: AppRequest,
  caseId: string,
): Promise<GeneralApplication | null> => {
  if (!isUsablePathSegment(caseId) || !(await databaseEnabled())) {
    return null;
  }
  const drafts = await getGeneralApplicationDraftsForCase(req, caseId);
  const stored = drafts.application?.payload?.generalApplication;
  if (!hasStoredGeneralApplication(stored as Partial<GeneralApplication>)) {
    return null;
  }
  return toGeneralApplication(stored as Partial<GeneralApplication>);
};

const upsertResponsePayload = async (
  req: AppRequest,
  patch: GeneralApplicationDraftPayload,
  applicationId?: string,
): Promise<void> => {
  if (!(await databaseEnabled())) {
    return;
  }
  const caseId = getRouteParam(req, 'id');
  const resolvedApplicationId = resolveApplicationId(req, applicationId);
  if (!isUsablePathSegment(caseId) || !isUsablePathSegment(resolvedApplicationId)) {
    return;
  }
  const existing = await getGeneralApplicationResponseDraft(req, resolvedApplicationId);
  const payload = existing?.payload ? {...existing.payload, ...patch} : patch;
  if (existing?.draftId) {
    await updateGeneralApplicationDraft(req, existing.draftId, caseId, resolvedApplicationId, payload);
    return;
  }
  const documentsOnly = patch.response === undefined && patch.helpWithFees === undefined;
  if (documentsOnly && (!Array.isArray(patch.documents) || patch.documents.length === 0)) {
    return;
  }
  await saveGeneralApplicationDraft(req, caseId, resolvedApplicationId, payload);
};

export const syncResponseDraft = async (req: AppRequest, response: GaResponse): Promise<void> => {
  await upsertResponsePayload(req, {response: response as unknown as Record<string, unknown>});
};

export const loadResponseDraft = async (req: AppRequest): Promise<GaResponse | null> => {
  if (!(await databaseEnabled())) {
    return null;
  }
  const applicationId = getRouteParam(req, 'appId');
  if (!isUsablePathSegment(applicationId)) {
    return null;
  }
  const draft = await getGeneralApplicationResponseDraft(req, applicationId);
  if (!draft?.payload?.response) {
    return null;
  }
  const response = Object.assign(new GaResponse(), draft.payload.response);
  if (!response.draftResponseCreatedAt && draft.createdAt) {
    response.draftResponseCreatedAt = new Date(draft.createdAt);
  }
  return response;
};

export const syncResponseDocuments = async (req: AppRequest, documents: UploadGAFiles[]): Promise<void> => {
  await upsertResponsePayload(req, {documents});
};

const payloadWithout = (
  payload: GeneralApplicationDraftPayload,
  field: 'documents' | 'helpWithFees',
): GeneralApplicationDraftPayload => {
  const next = {...payload};
  delete next[field];
  return next;
};

const payloadHasContent = (payload: GeneralApplicationDraftPayload): boolean =>
  payload.generalApplication !== undefined
  || payload.response !== undefined
  || payload.helpWithFees !== undefined
  || (Array.isArray(payload.documents) && payload.documents.length > 0);

const clearDurableResponseField = async (
  req: AppRequest,
  field: 'documents' | 'helpWithFees',
  applicationId?: string,
): Promise<void> => {
  if (!(await databaseEnabled())) {
    return;
  }
  const caseId = getRouteParam(req, 'id');
  const resolvedApplicationId = resolveApplicationId(req, applicationId);
  if (!isUsablePathSegment(caseId) || !isUsablePathSegment(resolvedApplicationId)) {
    return;
  }
  const existing = await getGeneralApplicationResponseDraft(req, resolvedApplicationId);
  if (!existing?.draftId) {
    return;
  }
  const payload = payloadWithout(existing.payload ?? {}, field);
  if (!payloadHasContent(payload)) {
    await deleteResponseDraftForApplication(req, resolvedApplicationId);
    return;
  }
  await updateGeneralApplicationDraft(req, existing.draftId, caseId, resolvedApplicationId, payload);
};

export const clearDurableResponseDocuments = (req: AppRequest): Promise<void> =>
  clearDurableResponseField(req, 'documents');

export const clearDurableHelpWithFees = (req: AppRequest, applicationId?: string): Promise<void> =>
  clearDurableResponseField(req, 'helpWithFees', applicationId);

export const loadResponseDocuments = async (req: AppRequest): Promise<UploadGAFiles[] | null> => {
  if (!(await databaseEnabled())) {
    return null;
  }
  const applicationId = getRouteParam(req, 'appId');
  if (!isUsablePathSegment(applicationId)) {
    return null;
  }
  const draft = await getGeneralApplicationResponseDraft(req, applicationId);
  const documents = draft?.payload?.documents;
  return Array.isArray(documents) ? documents as UploadGAFiles[] : null;
};

export const syncHelpWithFeesDraft = async (
  req: AppRequest,
  helpWithFees: GaHelpWithFees,
  applicationId?: string,
): Promise<void> => {
  const resolvedApplicationId = resolveApplicationId(req, applicationId);
  if (!isUsablePathSegment(resolvedApplicationId)) {
    logger.error('Help with fees draft was not written to the database because the application id is missing');
    throw new Error('Help with fees draft was not saved because the application id is missing');
  }
  await upsertResponsePayload(req, {helpWithFees: helpWithFees as unknown as Record<string, unknown>}, resolvedApplicationId);
};

export const loadHelpWithFeesDraft = async (
  req: AppRequest,
  applicationId?: string,
): Promise<GaHelpWithFees | null> => {
  if (!(await databaseEnabled())) {
    return null;
  }
  const resolvedApplicationId = resolveApplicationId(req, applicationId);
  if (!isUsablePathSegment(resolvedApplicationId)) {
    return null;
  }
  const draft = await getGeneralApplicationResponseDraft(req, resolvedApplicationId);
  if (!draft?.payload?.helpWithFees) {
    return null;
  }
  return Object.assign(new GaHelpWithFees(), draft.payload.helpWithFees);
};

export const deleteDurableResponseDraft = async (req: AppRequest): Promise<void> => {
  if (!(await databaseEnabled())) {
    return;
  }
  const applicationId = getRouteParam(req, 'appId');
  if (!isUsablePathSegment(applicationId)) {
    return;
  }
  await deleteResponseDraftForApplication(req, applicationId);
};

export const deleteDurableApplicationDraft = async (req: AppRequest, caseId: string): Promise<void> => {
  if (!isUsablePathSegment(caseId) || !(await databaseEnabled())) {
    return;
  }
  await deleteApplicationDraftForCase(req, caseId);
};

export const deleteDurableApplicationDraftsForUser = async (req: AppRequest): Promise<void> => {
  if (!(await databaseEnabled())) {
    return;
  }
  await deleteApplicationDraftsForUser(req);
};
