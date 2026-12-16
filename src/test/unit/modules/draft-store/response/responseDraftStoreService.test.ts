import {
  getResponseDraft,
  getResponseClaimById,
  createOrLoadResponse,
  updateResponseDraft,
  deleteResponseDraft,
} from 'modules/draft-store/response/responseDraftStoreService';
import {
  createOrLoadDraftResponseInDraftStoreDb,
  deleteDraftResponseFromDb,
  getDraftResponseForCaseFromDb,
  updateDraftResponseInDb,
} from 'modules/draft-store/response/responseDraftStoreDbService';
import * as draftStoreService from 'modules/draft-store/draftStoreService';
import {TTLCategory} from 'modules/draft-store/ttlConfig';
import {CivilServiceClient} from 'client/civilServiceClient';
import {isDraftDefendantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {CivilClaimResponse} from 'models/civilClaimResponse';
import {DraftClaimResponse} from 'models/draft/draftClaim';
import {ResponseType} from 'form/models/responseType';
import {Party} from 'models/party';

jest.mock('modules/draft-store/response/responseDraftStoreDbService');
jest.mock('modules/draft-store/draftStoreService');
jest.mock('app/auth/launchdarkly/launchDarklyClient');

const mockIsDraftDefendantResponseDatabaseEnabled = isDraftDefendantResponseDatabaseEnabled as jest.MockedFunction<typeof isDraftDefendantResponseDatabaseEnabled>;
const mockGetDraftForCaseFromDb = getDraftResponseForCaseFromDb as jest.MockedFunction<typeof getDraftResponseForCaseFromDb>;
const mockCreateOrLoadDraftInDb = createOrLoadDraftResponseInDraftStoreDb as jest.MockedFunction<typeof createOrLoadDraftResponseInDraftStoreDb>;
const mockUpdateDraftInDb = updateDraftResponseInDb as jest.MockedFunction<typeof updateDraftResponseInDb>;
const mockDeleteDraftFromDb = deleteDraftResponseFromDb as jest.MockedFunction<typeof deleteDraftResponseFromDb>;

describe('responseDraftStoreService Unit Tests', () => {
  let mockReq: AppRequest;

  const mockUserId = 'user1';
  const mockCaseId = '1790252856529614';
  const mockDraftId = 'draft-123';
  const redisKey = `draft-response:${mockUserId}:${mockCaseId}`;
  const journeyCacheKey = `${mockCaseId}${mockUserId}`;

  const mockRawResponse: DraftClaimResponse = {
    draftId: mockDraftId,
    caseId: mockCaseId,
    payload: {claimAmount: 1500},
    createdAt: '2026-08-01T10:00:00.000Z',
    updatedAt: '2026-08-01T11:00:00.000Z',
    expiresAt: '2026-09-01T10:00:00.000Z',
  };

  const redisStored = Object.assign(new CivilClaimResponse(), {
    id: redisKey,
    case_data: {claimAmount: 500, draftClaimCreatedAt: new Date('2026-08-01T10:00:00.000Z')},
  });

  const legacyRedisWithProgress = Object.assign(new CivilClaimResponse(), {
    id: journeyCacheKey,
    case_data: {
      claimAmount: 500,
      draftClaimCreatedAt: new Date('2026-08-01T10:00:00.000Z'),
      respondent1: Object.assign(new Party(), {responseType: ResponseType.FULL_DEFENCE}),
    },
  });

  const legacyJourneyCacheOnly = Object.assign(new CivilClaimResponse(), {
    id: journeyCacheKey,
    case_data: {claimAmount: 500, totalClaimAmount: 1500},
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(true);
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

  describe('getResponseDraft', () => {
    it('should throw if caseId is not numeric', async () => {
      await expect(getResponseDraft(mockReq, 'not-a-case')).rejects.toThrow(
        '[responseDraftStoreService] invalid caseId',
      );
    });

    it('should throw if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(getResponseDraft(invalidReq, mockCaseId)).rejects.toThrow(
        '[responseDraftStoreService] user id required to fetch response draft',
      );
    });

    it('should return redis draft when flag is off and redis has data', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(redisStored);

      const result = await getResponseDraft(mockReq, mockCaseId);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(redisKey, true);
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(result?.claimResponse.id).toBe(redisKey);
      expect(result?.rawResponse.payload).toEqual(expect.objectContaining({claimAmount: 500}));
    });

    it('should return null when flag is off and redis is empty', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(new CivilClaimResponse());

      expect(await getResponseDraft(mockReq, mockCaseId)).toBeNull();
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
    });

    it('should return redis draft when flag is on and redis already has data', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(redisStored);

      const result = await getResponseDraft(mockReq, mockCaseId);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(redisKey, true);
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(result?.claimResponse.id).toBe(redisKey);
      expect(result?.rawResponse.payload).toEqual(expect.objectContaining({claimAmount: 500}));
    });

    it('should load case draft from db when flag is on and redis is empty', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });

      const result = await getResponseDraft(mockReq, mockCaseId);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(redisKey, true);
      expect(mockGetDraftForCaseFromDb).toHaveBeenCalledWith(mockReq, mockCaseId);
      expect(result?.claimResponse.id).toBe(mockDraftId);
      expect(result?.rawResponse).toEqual(mockRawResponse);
      expect(result?.expiresAt).toBe(mockRawResponse.expiresAt);
    });

    it('should migrate a legacy redis draft with response progress onto the dedicated key', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(legacyRedisWithProgress)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: legacyRedisWithProgress.case_data,
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await getResponseDraft(mockReq, mockCaseId);

      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(redisKey, true);
      expect(draftStoreService.getDraftClaimFromStore).toHaveBeenCalledWith(journeyCacheKey, true);
      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(
        redisKey,
        expect.objectContaining({
          id: mockCaseId,
          respondent1: expect.objectContaining({responseType: ResponseType.FULL_DEFENCE}),
        }),
        true,
        mockUserId,
        TTLCategory.JOURNEY_CACHE,
      );
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(result?.rawResponse.payload).toEqual(expect.objectContaining({claimAmount: 500}));
    });

    it('should ignore legacy journey cache without response progress and load from db', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(legacyJourneyCacheOnly);
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });

      const result = await getResponseDraft(mockReq, mockCaseId);

      expect(draftStoreService.saveDraftClaim).not.toHaveBeenCalled();
      expect(mockGetDraftForCaseFromDb).toHaveBeenCalledWith(mockReq, mockCaseId);
      expect(result?.claimResponse.id).toBe(mockDraftId);
    });

    it('should return null when flag is on and no redis or db draft exists', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce(null);

      expect(await getResponseDraft(mockReq, mockCaseId)).toBeNull();
    });

    it('should treat redis read errors as a miss when the flag is off', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockRejectedValueOnce(new Error('redis down'));

      expect(await getResponseDraft(mockReq, mockCaseId)).toBeNull();
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
    });
  });

  describe('createOrLoadResponse', () => {
    it('should throw if caseId is not numeric', async () => {
      await expect(createOrLoadResponse(mockReq, 'bad-id')).rejects.toThrow(
        '[responseDraftStoreService] invalid caseId',
      );
    });

    it('should throw if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(createOrLoadResponse(invalidReq, mockCaseId)).rejects.toThrow(
        '[responseDraftStoreService] user id required to create/load draft',
      );
    });

    it('should continue on redis when flag is on and redis already has data', async () => {
      const mockClaim = Object.assign(new Claim(), {claimAmount: 900});
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(redisStored)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: {...mockClaim, id: mockCaseId},
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await createOrLoadResponse(mockReq, mockCaseId, mockClaim);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(
        redisKey,
        expect.objectContaining({id: mockCaseId, claimAmount: 900}),
        true,
        mockUserId,
        TTLCategory.JOURNEY_CACHE,
      );
      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(false);
    });

    it('should continue on redis after migrating a legacy draft with response progress', async () => {
      const mockClaim = Object.assign(new Claim(), {claimAmount: 900});
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(legacyRedisWithProgress)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: legacyRedisWithProgress.case_data,
        }))
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: {...mockClaim, id: mockCaseId},
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValue(undefined);

      const result = await createOrLoadResponse(mockReq, mockCaseId, mockClaim);

      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(false);
    });

    it('should return existing db draft without updating when no claim is provided', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });

      const result = await createOrLoadResponse(mockReq, mockCaseId);

      expect(mockUpdateDraftInDb).not.toHaveBeenCalled();
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(false);
      expect(result.claimResponse.id).toBe(mockDraftId);
    });

    it('should update existing db draft when claim is provided and redis is empty', async () => {
      const mockClaim = Object.assign(new Claim(), {claimAmount: 2000});
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });
      mockUpdateDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: {...mockRawResponse, payload: {claimAmount: 2000}},
      });

      const result = await createOrLoadResponse(mockReq, mockCaseId, mockClaim);

      expect(mockUpdateDraftInDb).toHaveBeenCalledWith(
        mockReq,
        mockDraftId,
        expect.objectContaining({id: mockCaseId, claimAmount: 2000}),
      );
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(false);
      expect(result.rawResponse.payload).toEqual({claimAmount: 2000});
    });

    it('should create a new db draft when none exists for the case', async () => {
      const mockClaim = Object.assign(new Claim(), {claimAmount: 1500});
      mockGetDraftForCaseFromDb.mockResolvedValueOnce(null);
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
        isNew: true,
      });

      const result = await createOrLoadResponse(mockReq, mockCaseId, mockClaim);

      expect(mockCreateOrLoadDraftInDb).toHaveBeenCalledWith(
        mockReq,
        expect.objectContaining({id: mockCaseId, claimAmount: 1500}),
      );
      expect(result.isNew).toBe(true);
      expect(result.claimResponse.id).toBe(mockDraftId);
    });

    it('should seed the first db draft from CCD when no claim is provided', async () => {
      const ccdClaim = Object.assign(new Claim(), {totalClaimAmount: 2500});
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(ccdClaim);
      mockGetDraftForCaseFromDb.mockResolvedValueOnce(null);
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
        isNew: true,
      });

      const result = await createOrLoadResponse(mockReq, mockCaseId);

      expect(CivilServiceClient.prototype.retrieveClaimDetails).toHaveBeenCalledWith(mockCaseId, mockReq);
      expect(mockCreateOrLoadDraftInDb).toHaveBeenCalledWith(
        mockReq,
        expect.objectContaining({id: mockCaseId, totalClaimAmount: 2500}),
      );
      expect(result.isNew).toBe(true);
    });

    it('should create a redis draft when flag is off and none exists', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      const mockClaim = Object.assign(new Claim(), {claimAmount: 700});
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(new CivilClaimResponse())
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: {...mockClaim, id: mockCaseId},
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await createOrLoadResponse(mockReq, mockCaseId, mockClaim);

      expect(draftStoreService.createDraftClaimInStoreWithExpiryTime).not.toHaveBeenCalled();
      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(
        redisKey,
        expect.objectContaining({id: mockCaseId}),
        true,
        mockUserId,
        TTLCategory.JOURNEY_CACHE,
      );
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(result.isNew).toBe(true);
    });
  });

  describe('updateResponseDraft', () => {
    const mockClaim = Object.assign(new Claim(), {claimAmount: 1200});

    it('should throw if caseId is not numeric', async () => {
      await expect(updateResponseDraft(mockReq, 'bad', mockClaim, mockDraftId)).rejects.toThrow(
        '[responseDraftStoreService] invalid caseId',
      );
    });

    it('should throw if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(updateResponseDraft(invalidReq, mockCaseId, mockClaim, mockDraftId)).rejects.toThrow(
        '[responseDraftStoreService] user id required to update draft',
      );
    });

    it('should throw if draftId is missing on the db path when redis is empty', async () => {
      await expect(updateResponseDraft(mockReq, mockCaseId, mockClaim)).rejects.toThrow(
        '[responseDraftStoreService] draft id required to update draft',
      );
    });

    it('should continue on redis when flag is on and redis already has data', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock)
        .mockResolvedValueOnce(redisStored)
        .mockResolvedValueOnce(Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: {...mockClaim, id: mockCaseId},
        }));
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await updateResponseDraft(mockReq, mockCaseId, mockClaim, mockDraftId);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(
        redisKey,
        expect.objectContaining({id: mockCaseId, claimAmount: 1200}),
        true,
        mockUserId,
        TTLCategory.JOURNEY_CACHE,
      );
      expect(mockUpdateDraftInDb).not.toHaveBeenCalled();
      expect(result.claimResponse.id).toBe(redisKey);
    });

    it('should put to db when flag is on and redis is empty', async () => {
      mockUpdateDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: mockRawResponse,
      });

      const result = await updateResponseDraft(mockReq, mockCaseId, mockClaim, mockDraftId);

      expect(mockUpdateDraftInDb).toHaveBeenCalledWith(
        mockReq,
        mockDraftId,
        expect.objectContaining({id: mockCaseId, claimAmount: 1200}),
      );
      expect(result.claimResponse.id).toBe(mockDraftId);
    });

    it('should update redis only when flag is off', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(
        Object.assign(new CivilClaimResponse(), {
          id: redisKey,
          case_data: {...mockClaim, id: mockCaseId},
        }),
      );
      (draftStoreService.saveDraftClaim as jest.Mock).mockResolvedValueOnce(undefined);

      await updateResponseDraft(mockReq, mockCaseId, mockClaim);

      expect(draftStoreService.saveDraftClaim).toHaveBeenCalledWith(
        redisKey,
        expect.objectContaining({id: mockCaseId}),
        true,
        mockUserId,
        TTLCategory.JOURNEY_CACHE,
      );
      expect(mockUpdateDraftInDb).not.toHaveBeenCalled();
    });
  });

  describe('getResponseClaimById', () => {
    it('should seed the database draft from CCD when the flag is on and none exists', async () => {
      const ccdClaim = Object.assign(new Claim(), {totalClaimAmount: 2500});
      jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(ccdClaim);
      mockGetDraftForCaseFromDb.mockResolvedValueOnce(null);
      mockCreateOrLoadDraftInDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: {...mockRawResponse, payload: {totalClaimAmount: 2500, id: mockCaseId}},
        isNew: true,
      });

      const claim = await getResponseClaimById(mockReq, mockCaseId);

      expect(CivilServiceClient.prototype.retrieveClaimDetails).toHaveBeenCalledWith(mockCaseId, mockReq);
      expect(claim.totalClaimAmount).toBe(2500);
      expect(claim.id).toBe(mockCaseId);
    });

    it('should return the existing database draft when the flag is on and redis is empty', async () => {
      mockGetDraftForCaseFromDb.mockResolvedValueOnce({
        claimResponse: new CivilClaimResponse(),
        rawResponse: {...mockRawResponse, payload: {totalClaimAmount: 900, id: mockCaseId}},
      });

      const claim = await getResponseClaimById(mockReq, mockCaseId);

      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(claim.totalClaimAmount).toBe(900);
    });

    it('should return the redis draft when the flag is on and redis already has data', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValue(redisStored);

      const claim = await getResponseClaimById(mockReq, mockCaseId);

      expect(mockGetDraftForCaseFromDb).not.toHaveBeenCalled();
      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(claim.claimAmount).toBe(500);
    });

    it('should return an empty claim from redis when the flag is off and no draft exists', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);

      const claim = await getResponseClaimById(mockReq, mockCaseId);

      expect(mockCreateOrLoadDraftInDb).not.toHaveBeenCalled();
      expect(draftStoreService.createDraftClaimInStoreWithExpiryTime).not.toHaveBeenCalled();
      expect(claim.totalClaimAmount).toBeUndefined();
    });
  });

  describe('deleteResponseDraft', () => {
    it('should throw if caseId is not numeric', async () => {
      await expect(deleteResponseDraft(mockReq, 'bad', mockDraftId)).rejects.toThrow(
        '[responseDraftStoreService] invalid caseId',
      );
    });

    it('should throw if user session id is missing', async () => {
      const invalidReq = {session: {}} as AppRequest;
      await expect(deleteResponseDraft(invalidReq, mockCaseId, mockDraftId)).rejects.toThrow(
        '[responseDraftStoreService] user id required to delete draft',
      );
    });

    it('should delete redis only when flag is on and redis already has data', async () => {
      (draftStoreService.getDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(redisStored);
      (draftStoreService.deleteDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(undefined);

      await deleteResponseDraft(mockReq, mockCaseId, mockDraftId);

      expect(draftStoreService.deleteDraftClaimFromStore).toHaveBeenCalledWith(redisKey);
      expect(mockDeleteDraftFromDb).not.toHaveBeenCalled();
    });

    it('should delete db draft and clear redis when flag is on and redis is empty', async () => {
      (draftStoreService.deleteDraftClaimFromStore as jest.Mock).mockResolvedValue(undefined);
      mockDeleteDraftFromDb.mockResolvedValueOnce(undefined);

      await deleteResponseDraft(mockReq, mockCaseId, mockDraftId);

      expect(mockDeleteDraftFromDb).toHaveBeenCalledWith(mockReq, mockDraftId);
      expect(draftStoreService.deleteDraftClaimFromStore).toHaveBeenCalledWith(redisKey);
    });

    it('should clear redis only when flag is off', async () => {
      mockIsDraftDefendantResponseDatabaseEnabled.mockResolvedValue(false);
      (draftStoreService.deleteDraftClaimFromStore as jest.Mock).mockResolvedValueOnce(undefined);

      await deleteResponseDraft(mockReq, mockCaseId, mockDraftId);

      expect(draftStoreService.deleteDraftClaimFromStore).toHaveBeenCalledWith(redisKey);
      expect(mockDeleteDraftFromDb).not.toHaveBeenCalled();
    });
  });
});
