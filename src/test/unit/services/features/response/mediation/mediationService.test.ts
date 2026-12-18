import * as draftStoreService from '../../../../../../main/modules/draft-store/draftStoreService';
import {
  getResponseClaimById,
  getResponseDraft,
  updateResponseDraft,
} from '../../../../../../main/modules/draft-store/response/responseDraftStoreService';
import {Claim} from '../../../../../../main/common/models/claim';
import {YesNo} from '../../../../../../main/common/form/models/yesNo';
import {
  getMediation,
  saveMediation,
} from '../../../../../../main/services/features/response/mediation/mediationService';
import {Mediation} from '../../../../../../main/common/models/mediation/mediation';
import {TestMessages} from '../../../../../utils/errorMessageTestConstants';
import {CaseState} from '../../../../../../main/common/form/models/claimDetails';
import {ClaimantResponse} from '../../../../../../main/common/models/claimantResponse';
import {AppRequest} from '../../../../../../main/common/models/AppRequest';

jest.mock('../../../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../../../main/modules/draft-store/response/responseDraftStoreService');

const caseId = '123';
const mediationPhoneNumber = '6000000';
const mediationExample = {
  canWeUse: {option: YesNo.YES, mediationPhoneNumber: mediationPhoneNumber},
  mediationDisagreement: {option: YesNo.YES},
};

const mockReq = {
  params: {id: caseId},
  session: {user: {id: 'user-1', accessToken: 'token'}},
} as unknown as AppRequest;

const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
const mockSaveDraftClaim = draftStoreService.saveDraftClaim as jest.Mock;
const mockGenerateRedisKey = draftStoreService.generateRedisKey as jest.Mock;
const mockGetResponseClaimById = getResponseClaimById as jest.Mock;
const mockGetResponseDraft = getResponseDraft as jest.Mock;
const mockUpdateResponseDraft = updateResponseDraft as jest.Mock;

const mockDraftResult = (claim: Claim) => ({
  claimResponse: {id: 'draft-123', case_data: claim},
  rawResponse: {draftId: 'draft-123', payload: claim},
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '',
  expiresAt: '',
});

describe('Mediation service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerateRedisKey.mockReturnValue('redis-key');
  });

  describe('get mediation form model', () => {
    it('should return an empty mediation model when no defendant draft data retrieved', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(new Claim());

      const result = await getMediation(mockReq);

      expect(mockGetCaseData).toHaveBeenCalled();
      expect(mockGetResponseClaimById).toHaveBeenCalledWith(mockReq, caseId);
      expect(result).toEqual(new Mediation());
    });

    it('should return an empty claimant mediation model when no data retrieved', async () => {
      const claim = new Claim();
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);

      const result = await getMediation(mockReq);

      expect(mockGetCaseData).toHaveBeenCalled();
      expect(mockGetResponseClaimById).not.toHaveBeenCalled();
      expect(result).toEqual(new Mediation());
    });

    it('should return populated form model when defendant data exists', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(createClaim());

      const mediation = await getMediation(mockReq);

      expect(mockGetResponseClaimById).toHaveBeenCalledWith(mockReq, caseId);
      expect(mediation).not.toBeNull();
      expect(mediation.canWeUse?.mediationPhoneNumber).toBe(mediationPhoneNumber);
      expect(mediation.canWeUse?.option).toBeTruthy();
      expect(mediation.mediationDisagreement?.option).toBeTruthy();
    });

    it('should return populated claimant form model when data exists', async () => {
      mockGetCaseData.mockResolvedValue(createClaimWithClaimantMediation());

      const mediation = await getMediation(mockReq);

      expect(mockGetResponseClaimById).not.toHaveBeenCalled();
      expect(mediation).not.toBeNull();
      expect(mediation.canWeUse?.mediationPhoneNumber).toBe(mediationPhoneNumber);
      expect(mediation.canWeUse?.option).toBeTruthy();
      expect(mediation.mediationDisagreement?.option).toBeTruthy();
    });

    it('should return defendant mediation from response draft when legacy Redis key is missing', async () => {
      mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
        if (!doNotThrowError) {
          throw new Error('Case not found...');
        }
        return new Claim();
      });
      mockGetResponseClaimById.mockResolvedValue(createClaim());

      const mediation = await getMediation(mockReq);

      expect(mockGetCaseData).toHaveBeenCalledWith('redis-key', true);
      expect(mockGetResponseClaimById).toHaveBeenCalledWith(mockReq, caseId);
      expect(mediation.canWeUse?.mediationPhoneNumber).toBe(mediationPhoneNumber);
    });

    it('should rethrow error when error occurs', async () => {
      mockGetCaseData.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(getMediation(mockReq)).rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });

  describe('save mediation data', () => {
    it('should save defendant data via response draft when mediation exists', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(createClaim()));
      mockUpdateResponseDraft.mockResolvedValue({});

      await saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement');

      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          mediation: expect.objectContaining({
            mediationDisagreement: {option: YesNo.NO},
          }),
          draftClaimCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
        'draft-123',
      );
    });

    it('should save claimant data successfully when mediation exist', async () => {
      mockGetCaseData.mockResolvedValue(createClaimWithClaimantMediation());
      mockSaveDraftClaim.mockResolvedValue(undefined);

      await saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement');

      expect(mockGetResponseDraft).not.toHaveBeenCalled();
      expect(mockSaveDraftClaim).toHaveBeenCalled();
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should save defendant data when mediation does not exist', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(new Claim()));
      mockUpdateResponseDraft.mockResolvedValue({});

      await saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement');

      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          mediation: expect.objectContaining({
            mediationDisagreement: {option: YesNo.NO},
          }),
        }),
        'draft-123',
      );
    });

    it('should save claimant data when mediation does not exist', async () => {
      const claim = new Claim();
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);
      mockSaveDraftClaim.mockResolvedValue(undefined);

      await saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement');

      expect(mockSaveDraftClaim).toHaveBeenCalled();
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should throw when no response draft is found for defendant', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseDraft.mockResolvedValue(null);

      await expect(saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement'))
        .rejects.toThrow('[mediationService] no response draft found');
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should save defendant mediation to response draft when legacy Redis key is missing', async () => {
      mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
        if (!doNotThrowError) {
          throw new Error('Case not found...');
        }
        return new Claim();
      });
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(createClaim()));
      mockUpdateResponseDraft.mockResolvedValue({});

      await saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement');

      expect(mockGetCaseData).toHaveBeenCalledWith('redis-key', true);
      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          mediation: expect.objectContaining({
            canWeUse: mediationExample.canWeUse,
            mediationDisagreement: {option: YesNo.NO},
          }),
        }),
        'draft-123',
      );
    });

    it('should rethrow error when error occurs', async () => {
      mockGetCaseData.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(saveMediation(mockReq, {option: YesNo.NO}, 'mediationDisagreement'))
        .rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });
});

function createClaim() {
  const claim = new Claim();
  claim.mediation = createMediation();
  return claim;
}

function createClaimWithClaimantMediation() {
  const claim = new Claim();
  claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
  claim.claimantResponse = new ClaimantResponse();
  claim.claimantResponse.mediation = createMediation();
  return claim;
}

function createMediation() {
  return new Mediation(
    mediationExample.canWeUse,
    mediationExample.mediationDisagreement,
  );
}
