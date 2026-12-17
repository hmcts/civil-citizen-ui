import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {CaseState} from 'form/models/claimDetails';
import {ClaimantResponse} from 'models/claimantResponse';
import {DraftClaimResponse} from 'models/draft/draftClaim';
import {CivilClaimResponse} from 'models/civilClaimResponse';
import {isDraftClaimantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {getCaseDataFromStore, getDraftClaimFromStore, saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {
  createOrLoadDraftResponseInDraftStoreDb,
  deleteDraftResponseFromDb,
  getDraftResponseForCaseFromDb,
  updateDraftResponseInDb,
} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService';
import {
  deleteClaimantResponseDraft,
  getClaimantResponseDraft,
  persistClaimantResponseClaim,
  readClaimantResponseClaim,
  saveClaimantResponseDraft,
} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';

jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isDraftClaimantResponseDatabaseEnabled: jest.fn(),
}));

jest.mock('modules/draft-store/draftStoreService', () => ({
  getCaseDataFromStore: jest.fn(),
  getDraftClaimFromStore: jest.fn(),
  saveDraftClaim: jest.fn(),
}));

jest.mock('modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService', () => ({
  createOrLoadDraftResponseInDraftStoreDb: jest.fn(),
  deleteDraftResponseFromDb: jest.fn(),
  getDraftResponseForCaseFromDb: jest.fn(),
  updateDraftResponseInDb: jest.fn(),
}));

const caseId = '1645882162449409';
const userId = '11111111-1111-1111-1111-111111111111';
const flagMock = isDraftClaimantResponseDatabaseEnabled as jest.Mock;
const getDbMock = getDraftResponseForCaseFromDb as jest.Mock;
const createDbMock = createOrLoadDraftResponseInDraftStoreDb as jest.Mock;
const updateDbMock = updateDraftResponseInDb as jest.Mock;
const deleteDbMock = deleteDraftResponseFromDb as jest.Mock;
const getRedisMock = getDraftClaimFromStore as jest.Mock;
const saveRedisMock = saveDraftClaim as jest.Mock;
const getCaseMock = getCaseDataFromStore as jest.Mock;

const requestFor = (id: string): AppRequest => ({
  params: {id},
  session: {user: {id: userId, accessToken: 'token'}},
} as unknown as AppRequest);

const draftFor = (progress = true): DraftClaimResponse => ({
  draftId: 'draft-1',
  caseId,
  payload: {
    id: caseId,
    applicant1: {type: 'INDIVIDUAL'},
    ccdState: CaseState.AWAITING_APPLICANT_INTENTION,
    claimantResponse: progress ? {hasAgreed: true} : undefined,
  },
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  expiresAt: '2026-12-02T00:00:00.000Z',
});

const dbResult = (raw: DraftClaimResponse, isNew = true) => ({
  claimResponse: {},
  rawResponse: raw,
  isNew,
});

const claimantClaim = (): Claim => {
  const claim = new Claim();
  claim.id = caseId;
  claim.applicant1 = {type: 'INDIVIDUAL'} as Claim['applicant1'];
  claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
  claim.claimantResponse = {hasAgreed: true} as unknown as ClaimantResponse;
  return claim;
};

const civilServiceShell = (): ClaimantResponse => ({
  suggestedPaymentIntention: {repaymentPlan: {}},
  chooseHowToProceed: {},
  courtProposedPlan: {},
  courtProposedDate: {},
  ccjRequest: {paidAmount: {option: 'no'}},
} as unknown as ClaimantResponse);

const claimWithResponse = (claimantResponse: ClaimantResponse): Claim => {
  const claim = claimantClaim();
  claim.claimantResponse = claimantResponse;
  return claim;
};

const redisStored = (claim: Claim): CivilClaimResponse => {
  const stored = new CivilClaimResponse();
  stored.id = `${caseId}${userId}`;
  stored.case_data = claim as never;
  return stored;
};

describe('claimantResponseDraftStoreService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getRedisMock.mockReset();
    getDbMock.mockReset();
    createDbMock.mockReset();
    updateDbMock.mockReset();
    deleteDbMock.mockReset();
    saveRedisMock.mockReset();
    getCaseMock.mockReset();
  });

  describe('getClaimantResponseDraft', () => {
    it('reads redis and does not call the database when the flag is off', async () => {
      flagMock.mockResolvedValue(false);
      const stored = new CivilClaimResponse();
      stored.id = `${caseId}${userId}`;
      stored.case_data = claimantClaim() as never;
      getRedisMock.mockResolvedValue(stored);

      const draft = await getClaimantResponseDraft(requestFor(caseId), caseId);

      expect(draft?.rawResponse.payload).toEqual(expect.objectContaining({id: caseId}));
      expect(getDbMock).not.toHaveBeenCalled();
    });

    it('returns null when the flag is on and the database has no row', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);

      await expect(getClaimantResponseDraft(requestFor(caseId), caseId)).resolves.toBeNull();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('returns the database draft without creating one when redis is empty', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(undefined);
      getDbMock.mockResolvedValue(dbResult(draftFor()));

      const draft = await getClaimantResponseDraft(requestFor(caseId), caseId);

      expect(draft?.rawResponse.draftId).toBe('draft-1');
      expect(draft?.fromRedis).toBe(false);
      expect(getDbMock).toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('returns the redis draft when redis has answers, even if a database row exists', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(redisStored(claimantClaim()));
      const databaseDraft = draftFor();
      databaseDraft.payload.claimantResponse = {hasAgreed: false};
      getDbMock.mockResolvedValue(dbResult(databaseDraft));

      const draft = await getClaimantResponseDraft(requestFor(caseId), caseId);

      expect(draft?.rawResponse.payload.claimantResponse).toEqual({hasAgreed: true});
      expect(draft?.fromRedis).toBe(true);
      expect(getDbMock).not.toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('returns unmigrated redis answers when the database has no row', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      getRedisMock.mockResolvedValue(redisStored(claimantClaim()));

      const draft = await getClaimantResponseDraft(requestFor(caseId), caseId);

      expect(draft?.rawResponse.payload.claimantResponse).toEqual({hasAgreed: true});
      expect(draft?.fromRedis).toBe(true);
      expect(getDbMock).not.toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('ignores a civil-service shell in redis and does not create a row', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      getRedisMock.mockResolvedValue(redisStored(claimWithResponse(civilServiceShell())));

      await expect(getClaimantResponseDraft(requestFor(caseId), caseId)).resolves.toBeNull();
      expect(getDbMock).toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('treats a chosen payment option as redis progress and does not read the database', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      getRedisMock.mockResolvedValue(redisStored(claimWithResponse({
        suggestedPaymentIntention: {paymentOption: 'IMMEDIATELY'},
      } as unknown as ClaimantResponse)));

      const draft = await getClaimantResponseDraft(requestFor(caseId), caseId);

      expect(draft?.fromRedis).toBe(true);
      expect(draft?.rawResponse.payload.claimantResponse).toEqual({
        suggestedPaymentIntention: {paymentOption: 'IMMEDIATELY'},
      });
      expect(getDbMock).not.toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
    });
  });

  describe('saveClaimantResponseDraft', () => {
    it('writes the journey redis key when the flag is off', async () => {
      flagMock.mockResolvedValue(false);
      const stored = new CivilClaimResponse();
      stored.case_data = claimantClaim() as never;
      getRedisMock.mockResolvedValue(stored);

      await saveClaimantResponseDraft(requestFor(caseId), caseId, claimantClaim());

      expect(saveRedisMock).toHaveBeenCalledWith(`${caseId}${userId}`, expect.any(Claim), true, userId);
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('keeps saving to redis when redis already has answers', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(redisStored(claimantClaim()));
      getDbMock.mockResolvedValue(dbResult(draftFor(), false));
      const incoming = new Claim();
      incoming.applicant1 = claimantClaim().applicant1;
      incoming.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      incoming.claimantResponse = {hasAgreed: false} as unknown as ClaimantResponse;

      const draft = await saveClaimantResponseDraft(requestFor(caseId), caseId, incoming);

      expect(saveRedisMock).toHaveBeenCalledWith(`${caseId}${userId}`, expect.objectContaining({
        id: caseId,
        claimantResponse: incoming.claimantResponse,
      }), true, userId);
      expect(getDbMock).not.toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
      expect(updateDbMock).not.toHaveBeenCalled();
      expect(draft.fromRedis).toBe(true);
    });

    it('creates a database row when redis holds only a civil-service shell', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(redisStored(claimWithResponse(civilServiceShell())));
      getDbMock.mockResolvedValue(null);
      createDbMock.mockResolvedValue(dbResult(draftFor(), true));

      await saveClaimantResponseDraft(requestFor(caseId), caseId, claimantClaim());

      expect(getDbMock).toHaveBeenCalled();
      expect(createDbMock).toHaveBeenCalled();
      expect(saveRedisMock).not.toHaveBeenCalled();
    });

    it('updates an existing database row and does not write redis', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(redisStored(claimWithResponse(civilServiceShell())));
      getDbMock.mockResolvedValue(dbResult(draftFor(), false));
      updateDbMock.mockResolvedValue(dbResult(draftFor(), false));

      const draft = await saveClaimantResponseDraft(requestFor(caseId), caseId, claimantClaim());

      expect(updateDbMock).toHaveBeenCalledWith(expect.anything(), 'draft-1', expect.any(Claim));
      expect(createDbMock).not.toHaveBeenCalled();
      expect(saveRedisMock).not.toHaveBeenCalled();
      expect(draft.fromRedis).toBe(false);
    });
  });

  describe('deleteClaimantResponseDraft', () => {
    it('does nothing when the flag is off', async () => {
      flagMock.mockResolvedValue(false);

      await deleteClaimantResponseDraft(requestFor(caseId), caseId);

      expect(deleteDbMock).not.toHaveBeenCalled();
    });

    it('deletes the database row and strips claimant response from the journey cache', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(dbResult(draftFor()));
      const stored = new CivilClaimResponse();
      stored.case_data = claimantClaim() as never;
      getRedisMock.mockResolvedValue(stored);

      await deleteClaimantResponseDraft(requestFor(caseId), caseId);

      expect(deleteDbMock).toHaveBeenCalledWith(expect.anything(), 'draft-1');
      const savedClaim = saveRedisMock.mock.calls[0][1] as Claim;
      expect(saveRedisMock).toHaveBeenCalledWith(`${caseId}${userId}`, savedClaim, true, userId);
      expect(savedClaim.claimantResponse).toBeUndefined();
      expect(savedClaim.applicant1).toEqual({type: 'INDIVIDUAL'});
    });

    it('strips a redis-only draft from the journey cache when there is no database row', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      getRedisMock.mockResolvedValue(redisStored(claimantClaim()));

      await deleteClaimantResponseDraft(requestFor(caseId), caseId);

      expect(deleteDbMock).not.toHaveBeenCalled();
      const savedClaim = saveRedisMock.mock.calls[0][1] as Claim;
      expect(savedClaim.claimantResponse).toBeUndefined();
    });
  });

  describe('read and persist', () => {
    it('returns the database claim for a claimant-response journey', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(dbResult(draftFor()));
      const redisClaim = claimantClaim();
      getCaseMock.mockResolvedValue(redisClaim);

      const claim = await readClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`);

      expect(claim.claimantResponse).toEqual(expect.objectContaining({hasAgreed: true}));
    });

    it('does not return a claimant-response draft for another journey already in redis', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(dbResult(draftFor()));
      const defendantClaim = new Claim();
      defendantClaim.applicant1 = {type: 'INDIVIDUAL'} as Claim['applicant1'];
      defendantClaim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
      getCaseMock.mockResolvedValue(defendantClaim);

      const claim = await readClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`);

      expect(claim).toBe(defendantClaim);
    });

    it('resumes an in-progress redis draft when the database has no row', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      const stored = new CivilClaimResponse();
      stored.case_data = claimantClaim() as never;
      getRedisMock.mockResolvedValue(stored);
      getCaseMock.mockResolvedValue(claimantClaim());

      const claim = await readClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`);

      expect(claim.claimantResponse).toEqual(expect.objectContaining({hasAgreed: true}));
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('does not resume claimant response from redis when the database draft is missing', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(null);
      getCaseMock.mockResolvedValue(claimantClaim());

      const claim = await readClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`);

      expect(claim.applicant1).toBeDefined();
      expect(claim.claimantResponse).toBeUndefined();
      expect(createDbMock).not.toHaveBeenCalled();
    });

    it('persists a claimant-response claim to the database when the flag is on', async () => {
      flagMock.mockResolvedValue(true);
      getDbMock.mockResolvedValue(dbResult(draftFor(), false));
      updateDbMock.mockResolvedValue(dbResult(draftFor(), false));

      await persistClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`, claimantClaim());

      expect(updateDbMock).toHaveBeenCalled();
      expect(saveRedisMock).not.toHaveBeenCalled();
    });

    it('persists to redis when a redis draft is already in progress', async () => {
      flagMock.mockResolvedValue(true);
      getRedisMock.mockResolvedValue(redisStored(claimantClaim()));

      await persistClaimantResponseClaim(requestFor(caseId), `${caseId}${userId}`, claimantClaim());

      expect(saveRedisMock).toHaveBeenCalledWith(`${caseId}${userId}`, expect.any(Claim), true, userId);
      expect(getDbMock).not.toHaveBeenCalled();
      expect(createDbMock).not.toHaveBeenCalled();
      expect(updateDbMock).not.toHaveBeenCalled();
    });
  });
});
