import {getDraftClaim, getDraftClaimForCase, updateDraftClaim, createOrLoadDraft, deleteDraftClaim, applyPaymentRetention} from 'modules/draft-store/draftStoreManagerService';
import {createOrLoadDraftClaimInDraftStoreDb, getActiveDraftFromDraftStoreDb, getDraftForCaseFromDraftStoreDb, updateDraftClaimInStore, applyPaymentRetentionInDraftStoreDb, deleteDraftClaimFromStore} from 'modules/draft-store/draftStoreDbService';
import {getCachedDraft, setCachedDraft, deleteCachedDraft} from 'modules/draft-store/draftClaimRedisCache';
import * as draftStoreService from 'modules/draft-store/draftStoreService';
import {isDraftClaimDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {CivilClaimResponse} from 'models/civilClaimResponse';
import {DraftClaimResponse} from 'models/draft/draftClaim';

jest.mock('modules/draft-store/draftStoreDbService');
jest.mock('modules/draft-store/draftClaimRedisCache');
jest.mock('modules/draft-store/draftStoreService');
jest.mock('app/auth/launchdarkly/launchDarklyClient');

const mockIsDraftClaimDatabaseEnabled = isDraftClaimDatabaseEnabled as jest.MockedFunction<typeof isDraftClaimDatabaseEnabled>;

const mockGetCachedDraft = getCachedDraft as jest.MockedFunction<typeof getCachedDraft>;
const mockSetCachedDraft = setCachedDraft as jest.MockedFunction<typeof setCachedDraft>;
const mockDeleteCachedDraft = deleteCachedDraft as jest.MockedFunction<typeof deleteCachedDraft>;

const mockGetActiveDraftFromDb = getActiveDraftFromDraftStoreDb as jest.MockedFunction<typeof getActiveDraftFromDraftStoreDb>;
const mockGetDraftForCaseFromDb = getDraftForCaseFromDraftStoreDb as jest.MockedFunction<typeof getDraftForCaseFromDraftStoreDb>;
const mockCreateOrLoadDraftInDb = createOrLoadDraftClaimInDraftStoreDb as jest.MockedFunction<typeof createOrLoadDraftClaimInDraftStoreDb>;
const mockUpdateDraftInDb = updateDraftClaimInStore as jest.MockedFunction<typeof updateDraftClaimInStore>;
const mockApplyPaymentRetentionInDb = applyPaymentRetentionInDraftStoreDb as jest.MockedFunction<typeof applyPaymentRetentionInDraftStoreDb>;
const mockDeleteDraftFromDb = deleteDraftClaimFromStore as jest.MockedFunction<typeof deleteDraftClaimFromStore>;

describe('draftStoreManagerService Unit Tests', () => {
  let mockReq: AppRequest;

  const mockUserId = 'user1';
  const mockDraftId = '123';

  const mockRawResponse: DraftClaimResponse = {
    draftId: mockDraftId,
    payload: {claimAmount: 1500},
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T11:00:00.000Z',
    expiresAt: '2026-09-01T10:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsDraftClaimDatabaseEnabled.mockResolvedValue(true);
    (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValue(new CivilClaimResponse());

    mockReq = {
      session: {
        user: {
          id: mockUserId,
          accessToken: 'mock-token',
        },
      },
    } as unknown as AppRequest;
  });

  describe('getDraftClaim', () => {
    it('should throw an error if the user session ID is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(getDraftClaim(invalidReq)).rejects.toThrow(
        '[draftStoreManagerService] user Id required to fetch draft',
      );
    });

    it('should continue on Redis when the flag is on and a Redis draft already exists', async () => {
      const stored = Object.assign(new CivilClaimResponse(), {
        id: mockUserId,
        case_data: {claimAmount: 500},
      });
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(stored);

      const result = await getDraftClaim(mockReq);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(mockUserId, true);
      expect(mockGetCachedDraft).not.toHaveBeenCalled();
      expect(mockGetActiveDraftFromDb).not.toHaveBeenCalled();
      expect(result?.claimResponse.id).toBe(mockUserId);
      expect(result?.rawResponse.payload).toEqual(expect.objectContaining({claimAmount: 500}));
    });

    it('cache hit: should return manager result directly from redis cache without querying db', async () => {
      mockGetCachedDraft.mockResolvedValueOnce(mockRawResponse);

      const result = await getDraftClaim(mockReq);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(mockUserId, true);
      expect(mockGetCachedDraft).toHaveBeenCalledWith(mockUserId);
      expect(mockGetActiveDraftFromDb).not.toHaveBeenCalled();
      expect(result).not.toBeNull();
      expect(result?.claimResponse.id).toBe(mockDraftId);
      expect(result?.createdAt).toBe(mockRawResponse.createdAt);
      expect(result?.expiresAt).toBe(mockRawResponse.expiresAt);
    });

    it('cache miss should query db api and use redis cache when active draft is found', async() => {
      mockGetCachedDraft.mockResolvedValueOnce(null);
      mockGetActiveDraftFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });
      const result = await getDraftClaim(mockReq);

      expect(mockGetCachedDraft).toHaveBeenCalledWith(mockUserId);
      expect(mockGetActiveDraftFromDb).toHaveBeenCalledWith(mockReq);
      expect(result?.claimResponse.id).toBe(mockDraftId);
      expect(result?.rawResponse).toEqual(mockRawResponse);
    });

    it('should throw if redis cache throws an exception', async () => {
      mockGetCachedDraft.mockRejectedValueOnce(new Error('Redis error'));

      await expect(getDraftClaim(mockReq)).rejects.toThrow('Redis error');
      expect(mockGetActiveDraftFromDb).not.toHaveBeenCalled();
    });

    it('cache miss and db 404 should return null if not active draft exists in db', async () => {
      mockGetCachedDraft.mockResolvedValueOnce(null);
      mockGetActiveDraftFromDb.mockResolvedValueOnce(null);

      const result = await getDraftClaim(mockReq);

      expect(result).toBeNull();
      expect(mockSetCachedDraft).not.toHaveBeenCalled();
    });

    it('should rethrow database errors', async () => {
      mockGetCachedDraft.mockResolvedValueOnce(null);
      const dbError = new Error('database connection failed');
      mockGetActiveDraftFromDb.mockRejectedValueOnce(dbError);

      await expect(getDraftClaim(mockReq)).rejects.toThrow('database connection failed');
    });
  });

  describe('active draft lookup is made once per request', () => {
    const dbResult = () => ({
      claimResponse: new CivilClaimResponse(),
      rawResponse: {...mockRawResponse, payload: {claimAmount: 1500, applicant1: {partyName: 'A'}}},
    });

    it('should call civil-service once when getDraftClaim is called several times for the same request', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());

      const first = await getDraftClaim(mockReq);
      const second = await getDraftClaim(mockReq);
      const third = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
      expect(second?.rawResponse).toEqual(first?.rawResponse);
      expect(third?.claimResponse.id).toBe(mockDraftId);
    });

    it('should share one in-flight call when getDraftClaim is called concurrently for the same request', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());

      await Promise.all([getDraftClaim(mockReq), getDraftClaim(mockReq)]);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
    });

    it('should remember that no active draft exists for the rest of the request', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(null);

      expect(await getDraftClaim(mockReq)).toBeNull();
      expect(await getDraftClaim(mockReq)).toBeNull();
      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
    });

    it('should call civil-service again for a different request', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());
      const otherReq = {session: {user: {id: mockUserId, accessToken: 'mock-token'}}} as unknown as AppRequest;

      await getDraftClaim(mockReq);
      await getDraftClaim(otherReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(2);
    });

    it('should give each caller its own copy so changes by one caller are not seen by another', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());

      const first = await getDraftClaim(mockReq);
      (first?.rawResponse.payload.applicant1 as {partyName: string}).partyName = 'changed';
      const second = await getDraftClaim(mockReq);

      expect((second?.rawResponse.payload.applicant1 as {partyName: string}).partyName).toBe('A');
    });

    it('should not remember a failed lookup', async () => {
      mockGetActiveDraftFromDb.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(dbResult());

      await expect(getDraftClaim(mockReq)).rejects.toThrow('timeout');
      const result = await getDraftClaim(mockReq);

      expect(result?.claimResponse.id).toBe(mockDraftId);
      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(2);
    });

    it('should return the updated draft after updateDraftClaim without another civil-service call', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());
      const updatedRaw = {...mockRawResponse, payload: {claimAmount: 9999}};
      mockUpdateDraftInDb.mockResolvedValueOnce({claimResponse: new CivilClaimResponse(), rawResponse: updatedRaw});

      await getDraftClaim(mockReq);
      await updateDraftClaim(mockReq, new Claim(), mockDraftId);
      const result = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
      expect(result?.rawResponse.payload).toEqual({claimAmount: 9999});
    });

    it('should treat the draft as no longer active once updateDraftClaim links it to a case', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());
      const linkedRaw = {...mockRawResponse, caseId: '1790252856529614'};
      mockUpdateDraftInDb.mockResolvedValueOnce({claimResponse: new CivilClaimResponse(), rawResponse: linkedRaw});

      await getDraftClaim(mockReq);
      await updateDraftClaim(mockReq, new Claim(), mockDraftId);
      const result = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
      expect(result).toBeNull();
    });

    it('should return the created draft after createOrLoadDraft without another civil-service call', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(null);
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({claimResponse: new CivilClaimResponse(), rawResponse: mockRawResponse, isNew: true});

      expect(await getDraftClaim(mockReq)).toBeNull();
      await createOrLoadDraft(mockReq);
      const result = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
      expect(result?.claimResponse.id).toBe(mockDraftId);
    });

    it('should return the draft after applyPaymentRetention without another civil-service call', async () => {
      mockGetActiveDraftFromDb.mockResolvedValue(dbResult());
      const retainedRaw = {...mockRawResponse, expiresAt: '2027-01-01T00:00:00.000Z'};
      mockApplyPaymentRetentionInDb.mockResolvedValueOnce({claimResponse: new CivilClaimResponse(), rawResponse: retainedRaw});

      await getDraftClaim(mockReq);
      await applyPaymentRetention(mockReq, mockDraftId);
      const result = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(1);
      expect(result?.expiresAt).toBe('2027-01-01T00:00:00.000Z');
    });

    it('should look up civil-service again after deleteDraftClaim', async () => {
      mockGetActiveDraftFromDb.mockResolvedValueOnce(dbResult()).mockResolvedValueOnce(null);

      await getDraftClaim(mockReq);
      await deleteDraftClaim(mockReq, mockDraftId);
      const result = await getDraftClaim(mockReq);

      expect(mockGetActiveDraftFromDb).toHaveBeenCalledTimes(2);
      expect(result).toBeNull();
    });
  });

  describe('getDraftClaimForCase', () => {
    const caseId = '1790252856529614';

    it('should return manager result for the draft linked to the case', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: {...mockRawResponse, caseId},
      });

      const result = await getDraftClaimForCase(mockReq, caseId);

      expect(mockGetDraftForCaseFromDb).toHaveBeenCalledWith(mockReq, caseId);
      expect(result?.claimResponse.id).toBe(mockDraftId);
      expect(result?.rawResponse.caseId).toBe(caseId);
    });

    it('should return null when no draft is linked to the case', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce(null);

      expect(await getDraftClaimForCase(mockReq, caseId)).toBeNull();
    });

    it('should return null without calling the db when the draft database flag is disabled', async () => {
      mockIsDraftClaimDatabaseEnabled.mockResolvedValue(false);

      expect(await getDraftClaimForCase(mockReq, caseId)).toBeNull();
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
    });
  });

  describe('createOrLoadDraft', () => {
    it('should throw an error if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(createOrLoadDraft(invalidReq)).rejects.toThrow(
        '[draftStoreManagerService] user id required to create/load draft',
      );
    });

    it('should execute POST db call first, use redis and set isNew to true for 201 created', async () => {
      const mockClaim = new Claim();
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
        isNew: true,
      });

      const result = await createOrLoadDraft(mockReq, mockClaim);

      expect(mockCreateOrLoadDraftInDb).toHaveBeenCalledWith(mockReq, mockClaim);
      expect(result.isNew).toBe(true);
      expect(result.claimResponse.id).toBe(mockDraftId);
    });

    it('should set isNew=false when POST loads an existing draft (200)', async () => {
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
        isNew: false,
      });

      const result = await createOrLoadDraft(mockReq);

      expect(result.isNew).toBe(false);
    });

    it('should continue on Redis when the flag is on and a Redis draft already exists', async () => {
      const mockClaim = new Claim();
      const stored = Object.assign(new CivilClaimResponse(), {
        id: mockUserId,
        case_data: {claimAmount: 500},
      });
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(stored)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: mockUserId,
          case_data: mockClaim,
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await createOrLoadDraft(mockReq, mockClaim);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(mockUserId, mockClaim, true, mockUserId);
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(false);
      expect(result.claimResponse.id).toBe(mockUserId);
    });

    it('regression: after redis working draft is cleared, createOrLoadDraft starts a fresh db draft', async () => {
      const mockClaim = new Claim();
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(new CivilClaimResponse());
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
        isNew: true,
      });

      const result = await createOrLoadDraft(mockReq, mockClaim);

      expect(mockCreateOrLoadDraftInDb).toHaveBeenCalledWith(mockReq, mockClaim);
      expect(result.isNew).toBe(true);
      expect(result.claimResponse.id).toBe(mockDraftId);
    });
  });

  describe('updateDraftClaim', () => {
    it('should throw an error if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(updateDraftClaim(invalidReq, new Claim(), mockDraftId)).rejects.toThrow(
        '[draftStoreManagerService] user id required to update draft',
      );
    });

    it('should throw an error if draftId is missing', async () => {
      await expect(updateDraftClaim(mockReq, new Claim(), '')).rejects.toThrow(
        '[draftStoreManagerService] draft id required to update draft',
      );
    });

    it('should execute PUT db update first, then use cache', async () => {
      const mockClaim = new Claim();
      mockUpdateDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });
      const result = await updateDraftClaim(mockReq, mockClaim, mockDraftId);
      expect(mockUpdateDraftInDb).toHaveBeenCalledWith(mockReq, mockDraftId, mockClaim);
      expect(result.claimResponse.id).toBe(mockDraftId);
    });

    it('should update Redis when the flag is on and a Redis draft already exists', async () => {
      const mockClaim = new Claim();
      const stored = Object.assign(new CivilClaimResponse(), {
        id: mockUserId,
        case_data: {claimAmount: 500},
      });
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(stored)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: mockUserId,
          case_data: mockClaim,
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await updateDraftClaim(mockReq, mockClaim, mockDraftId);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(mockUserId, mockClaim, true, mockUserId);
      expect(mockUpdateDraftInDb).not.toHaveBeenCalled();
      expect(result.claimResponse.id).toBe(mockUserId);
    });
  });

  describe('deleteDraftClaim', () => {
    it('should throw an error if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(deleteDraftClaim(invalidReq, mockDraftId)).rejects.toThrow(
        '[draftStoreManagerService] user id required to delete draft',
      );
    });

    it('should execute DELETE from db first and then evict from redis second', async () => {
      mockDeleteDraftFromDb.mockResolvedValueOnce();
      mockDeleteCachedDraft.mockResolvedValueOnce();

      await deleteDraftClaim(mockReq, mockDraftId);

      expect(mockDeleteDraftFromDb).toHaveBeenCalledWith(mockReq, mockDraftId);
      expect(mockDeleteCachedDraft).toHaveBeenCalledWith(mockUserId);
    });

    it('should delete from Redis when the flag is on and a Redis draft already exists', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(
        Object.assign(new CivilClaimResponse(), {id: mockUserId, case_data: {claimAmount: 500}}),
      );
      (draftStoreService.deleteDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(undefined);

      await deleteDraftClaim(mockReq, mockDraftId);

      expect(draftStoreService.deleteDraftClaimFromStore).toHaveBeenCalledWith(mockUserId);
      expect(mockDeleteDraftFromDb).not.toHaveBeenCalled();
      expect(mockDeleteCachedDraft).not.toHaveBeenCalled();
    });
  });

  describe('applyPaymentRetention', () => {
    it('should call db payment retention and clear cache when flag enabled', async () => {
      mockApplyPaymentRetentionInDb.mockResolvedValueOnce({
        claimResponse: Object.assign(new CivilClaimResponse(), {id: mockDraftId}),
        rawResponse: mockRawResponse,
      });
      mockDeleteCachedDraft.mockResolvedValueOnce();

      const result = await applyPaymentRetention(mockReq, mockDraftId);

      expect(mockApplyPaymentRetentionInDb).toHaveBeenCalledWith(mockReq, mockDraftId);
      expect(mockDeleteCachedDraft).toHaveBeenCalledWith(mockUserId);
      expect(result?.expiresAt).toBe(mockRawResponse.expiresAt);
    });

    it('should no-op when the flag is on but the draft is still on Redis', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(
        Object.assign(new CivilClaimResponse(), {id: mockUserId, case_data: {claimAmount: 500}}),
      );

      const result = await applyPaymentRetention(mockReq, mockDraftId);

      expect(result).toBeNull();
      expect(mockApplyPaymentRetentionInDb).not.toHaveBeenCalled();
    });
  });

  describe('when draft claim database flag is disabled', () => {
    beforeEach(() => {
      mockIsDraftClaimDatabaseEnabled.mockResolvedValue(false);
    });

    it('getDraftClaim should read from redis and not call the db', async () => {
      const stored = Object.assign(new CivilClaimResponse(), {
        id: mockUserId,
        case_data: {claimAmount: 1500},
      });
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(stored);

      const result = await getDraftClaim(mockReq);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(mockUserId, true);
      expect(mockGetCachedDraft).not.toHaveBeenCalled();
      expect(mockGetActiveDraftFromDb).not.toHaveBeenCalled();
      expect(result?.claimResponse.id).toBe(mockUserId);
    });

    it('getDraftClaim should return null when redis has no case data', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(new CivilClaimResponse());

      const result = await getDraftClaim(mockReq);

      expect(result).toBeNull();
    });

    it('createOrLoadDraft should create a redis draft when none exists', async () => {
      const mockClaim = new Claim();
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: mockUserId,
          case_data: mockClaim,
        }));
      (draftStoreService.createDraftClaimInStoreWithExpiryTime as jest.Mock).mockResolvedValueOnce(undefined);
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await createOrLoadDraft(mockReq, mockClaim);

      expect(draftStoreService.createDraftClaimInStoreWithExpiryTime).toHaveBeenCalledWith(mockUserId);
      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(mockUserId, mockClaim, true, mockUserId);
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(true);
    });

    it('updateDraftClaim should save to redis and not call the db', async () => {
      const mockClaim = new Claim();
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(
        Object.assign(new CivilClaimResponse(), {id: mockUserId, case_data: mockClaim}),
      );

      await updateDraftClaim(mockReq, mockClaim, mockDraftId);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(mockUserId, mockClaim, true, mockUserId);
      expect(mockUpdateDraftInDb).not.toHaveBeenCalled();
    });

    it('applyPaymentRetention should no-op and not call the db', async () => {
      const result = await applyPaymentRetention(mockReq, mockDraftId);

      expect(result).toBeNull();
      expect(mockApplyPaymentRetentionInDb).not.toHaveBeenCalled();
    });

    it('deleteDraftClaim should delete from redis and not call the db', async () => {
      (draftStoreService.deleteDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(undefined);

      await deleteDraftClaim(mockReq, mockDraftId);

      expect(draftStoreService.deleteDraftClaimFromStore).toHaveBeenCalledWith(mockUserId);
      expect(mockDeleteDraftFromDb).not.toHaveBeenCalled();
      expect(mockDeleteCachedDraft).not.toHaveBeenCalled();
    });
  });
});
