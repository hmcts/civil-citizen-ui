import {AsyncLocalStorage} from 'node:async_hooks';
import {isGeneralApplicationDraftDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {getRouteParam, isUsablePathSegment} from 'common/utils/routeParamUtils';
import {GeneralApplication, hasStoredGeneralApplication, toGeneralApplication} from 'common/models/generalApplication/GeneralApplication';
import {GaResponse} from 'common/models/generalApplication/response/gaResponse';
import {GaHelpWithFees} from 'models/generalApplication/gaHelpWithFees';
import {UploadGAFiles} from 'models/generalApplication/uploadGAFiles';
import {Claim} from 'models/claim';
import {generalApplicationRequestContext} from './generalApplicationRequestContext';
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

const skipDurableWrite = new AsyncLocalStorage<true>();

export type GeneralApplicationSyncResult = 'saved' | 'outside-request' | 'not-saved';

export const applicationIdFromRedisKey = (redisKey: string): string | undefined => {
  const userId = generalApplicationRequestContext.getStore()?.session?.user?.id;
  if (!userId || !redisKey?.endsWith(userId) || redisKey.length <= userId.length) {
    return undefined;
  }
  const applicationId = redisKey.slice(0, redisKey.length - userId.length);
  return isUsablePathSegment(applicationId) ? applicationId : undefined;
};

export const withoutDurableWrite = <T>(work: () => Promise<T>): Promise<T> =>
  skipDurableWrite.run(true, work);

const writesAreSkipped = (): boolean => skipDurableWrite.getStore() === true;

const databaseEnabled = async (): Promise<boolean> =>
  Boolean(await isGeneralApplicationDraftDatabaseEnabled());

const requestFor = (redisKey: string): {req: AppRequest; caseId: string} | null => {
  const req = generalApplicationRequestContext.getStore();
  if (!req) {
    return null;
  }
  const caseId = getRouteParam(req, 'id');
  const userId = req.session?.user?.id ?? '';
  if (!isUsablePathSegment(caseId)) {
    return null;
  }
  if (redisKey !== caseId && redisKey !== `${caseId}${userId}`) {
    return null;
  }
  return {req, caseId};
};

export const syncGeneralApplicationDraft = async (
  redisKey: string,
  claim: Claim,
): Promise<GeneralApplicationSyncResult> => {
  if (writesAreSkipped() || !hasStoredGeneralApplication(claim?.generalApplication) || !(await databaseEnabled())) {
    return 'not-saved';
  }
  if (!generalApplicationRequestContext.getStore()) {
    return 'outside-request';
  }
  const current = requestFor(redisKey);
  if (!current) {
    logger.error(`General application draft was not written to the database because the redis key does not match the case. redisKey: ${redisKey}`);
    return 'not-saved';
  }
  await saveGeneralApplicationDraft(current.req, current.caseId, undefined, {
    generalApplication: claim.generalApplication as unknown as Record<string, unknown>,
  });
  return 'saved';
};

export const hydrateGeneralApplicationDraft = async (redisKey: string, claim: Claim): Promise<boolean> => {
  if (hasStoredGeneralApplication(claim?.generalApplication)) {
    return false;
  }
  const current = requestFor(redisKey);
  if (!current || !(await databaseEnabled())) {
    return false;
  }
  const drafts = await getGeneralApplicationDraftsForCase(current.req, current.caseId);
  const stored = drafts.application?.payload?.generalApplication;
  if (!hasStoredGeneralApplication(stored as Partial<GeneralApplication>)) {
    return false;
  }
  claim.generalApplication = toGeneralApplication(stored as Partial<GeneralApplication>);
  return true;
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

const resolveApplicationId = (req: AppRequest, applicationId?: string): string =>
  isUsablePathSegment(applicationId) ? applicationId.trim() : getRouteParam(req, 'appId');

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

export const syncResponseDraft = async (response: GaResponse): Promise<void> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || writesAreSkipped()) {
    return;
  }
  await upsertResponsePayload(req, {response: response as unknown as Record<string, unknown>});
};

export const loadResponseDraft = async (): Promise<GaResponse | null> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || !(await databaseEnabled())) {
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

export const syncResponseDocuments = async (documents: UploadGAFiles[]): Promise<void> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || writesAreSkipped()) {
    return;
  }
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
  field: 'documents' | 'helpWithFees',
  applicationId?: string,
): Promise<void> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || !(await databaseEnabled())) {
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

export const clearDurableResponseDocuments = (): Promise<void> => clearDurableResponseField('documents');

export const clearDurableHelpWithFees = (applicationId?: string): Promise<void> =>
  clearDurableResponseField('helpWithFees', applicationId);

export const loadResponseDocuments = async (): Promise<UploadGAFiles[] | null> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || !(await databaseEnabled())) {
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
  helpWithFees: GaHelpWithFees,
  applicationId?: string,
): Promise<void> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || writesAreSkipped()) {
    return;
  }
  const resolvedApplicationId = resolveApplicationId(req, applicationId);
  if (!isUsablePathSegment(resolvedApplicationId)) {
    logger.error('Help with fees draft was not written to the database because the application id is missing');
    throw new Error('Help with fees draft was not saved because the application id is missing');
  }
  await upsertResponsePayload(req, {helpWithFees: helpWithFees as unknown as Record<string, unknown>}, resolvedApplicationId);
};

export const loadHelpWithFeesDraft = async (applicationId?: string): Promise<GaHelpWithFees | null> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || !(await databaseEnabled())) {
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

export const deleteDurableResponseDraft = async (): Promise<void> => {
  const req = generalApplicationRequestContext.getStore();
  if (!req || !(await databaseEnabled())) {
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
