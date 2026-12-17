import * as draftStoreService from '../../../../../../main/modules/draft-store/draftStoreService';
import {Claim} from '../../../../../../main/common/models/claim';
import {YesNo} from '../../../../../../main/common/form/models/yesNo';
import {
  getMediation,
  saveMediation,
  saveMediationCarm,
} from '../../../../../../main/services/features/response/mediation/mediationService';
import {Mediation} from '../../../../../../main/common/models/mediation/mediation';
import {TestMessages} from '../../../../../utils/errorMessageTestConstants';
import {CaseState} from '../../../../../../main/common/form/models/claimDetails';
import {ClaimantResponse} from '../../../../../../main/common/models/claimantResponse';
import {AppRequest} from '../../../../../../main/common/models/AppRequest';
import {Party} from '../../../../../../main/common/models/party';
import {isDraftClaimantResponseDatabaseEnabled} from '../../../../../../main/app/auth/launchdarkly/launchDarklyClient';
import {
  getDraftResponseForCaseFromDb,
  updateDraftResponseInDb,
} from '../../../../../../main/modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService';
jest.mock('../../../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../../../main/app/auth/launchdarkly/launchDarklyClient', () => ({
  isDraftClaimantResponseDatabaseEnabled: jest.fn(),
}));
jest.mock('../../../../../../main/modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService', () => ({
  getDraftResponseForCaseFromDb: jest.fn(),
  updateDraftResponseInDb: jest.fn(),
  createOrLoadDraftResponseInDraftStoreDb: jest.fn(),
  deleteDraftResponseFromDb: jest.fn(),
}));

const claimId = '123';
const mediationPhoneNumber = '6000000';
const mediationExample = {
  canWeUse: {option: YesNo.YES, mediationPhoneNumber: mediationPhoneNumber},
  mediationDisagreement: {option: YesNo.YES},
};

describe('Mediation service', () => {
  describe('get mediation form model', () => {
    it('should return an empty mediation model when no data retrieved', async () => {
      //Given
      const spyGetCaseDataFromStore = jest.spyOn(draftStoreService, 'getCaseDataFromStore');
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return new Claim();
      });
      //When
      const result = await getMediation(claimId);
      //Then
      expect(spyGetCaseDataFromStore).toHaveBeenCalled();
      expect(result).toEqual(new Mediation());
    });
    it('should return an empty claimant mediation model when no data retrieved', async () => {
      //Given
      const spyGetCaseDataFromStore = jest.spyOn(draftStoreService, 'getCaseDataFromStore');
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        const claim = new Claim();
        claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
        return claim;
      });
      //When
      const result = await getMediation(claimId);
      //Then
      expect(spyGetCaseDataFromStore).toHaveBeenCalled();
      expect(result).toEqual(new Mediation());
    });
    it('should return populated form model when data exists', async () => {
      //Given
      const spyGetCaseDataFromStore = jest.spyOn(draftStoreService, 'getCaseDataFromStore');
      const claim = createClaim();
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return claim;
      });
      //When
      const mediation = await getMediation(claimId);
      //Then
      expect(spyGetCaseDataFromStore).toHaveBeenCalled();
      expect(mediation).not.toBeNull();
      expect(mediation.canWeUse?.mediationPhoneNumber).toBe(mediationPhoneNumber);
      expect(mediation.canWeUse?.option).toBeTruthy();
      expect(mediation.mediationDisagreement?.option).toBeTruthy();
    });
    it('should return populated claimant form model when data exists', async () => {
      //Given
      const spyGetCaseDataFromStore = jest.spyOn(draftStoreService, 'getCaseDataFromStore');
      const claim = createClaimWithClaimantMediation();
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return claim;
      });
      //When
      const mediation = await getMediation(claimId);
      //Then
      expect(spyGetCaseDataFromStore).toHaveBeenCalled();
      expect(mediation).not.toBeNull();
      expect(mediation.canWeUse?.mediationPhoneNumber).toBe(mediationPhoneNumber);
      expect(mediation.canWeUse?.option).toBeTruthy();
      expect(mediation.mediationDisagreement?.option).toBeTruthy();
    });
    it('should rethrow error when error occurs', async () => {
      //When
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        throw new Error(TestMessages.REDIS_FAILURE);
      });
      //Then
      await expect(getMediation(claimId)).rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });

  describe('save mediation data', () => {
    it('should save data successfully when mediation exist', async () => {
      //Given
      const spySave = jest.spyOn(draftStoreService, 'saveDraftClaim');
      const claim = createClaim();
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return claim;
      });
      //When
      await saveMediation(claimId, {option: YesNo.NO}, 'mediationDisagreement');
      //Then
      expect(spySave).toHaveBeenCalled();
      const mediation = await getMediation(claimId);
      expect(mediation.mediationDisagreement?.option).toBe(YesNo.NO);
    });
    it('should save claimant data successfully when mediation exist', async () => {
      //Given
      const spySave = jest.spyOn(draftStoreService, 'saveDraftClaim');
      const claim = createClaimWithClaimantMediation();
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return claim;
      });
      //When
      await saveMediation(claimId, {option: YesNo.NO}, 'mediationDisagreement');
      //Then
      expect(spySave).toHaveBeenCalled();
      const mediation = await getMediation(claimId);
      expect(mediation.mediationDisagreement?.option).toBe(YesNo.NO);
    });
    it('should save data successfully when claimant mediation doesn´t exist', async () => {
      //Given
      const spySave = jest.spyOn(draftStoreService, 'saveDraftClaim');
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        return new Claim();
      });
      //When
      await saveMediation(claimId, {option: YesNo.NO}, 'mediationDisagreement');
      //Then
      expect(spySave).toHaveBeenCalled();
    });
    it('should save data successfully when mediation doesn´t exist', async () => {
      //Given
      const spySave = jest.spyOn(draftStoreService, 'saveDraftClaim');
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        const claim = new Claim();
        claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
        return claim;
      });
      //When
      await saveMediation(claimId, {option: YesNo.NO}, 'mediationDisagreement');
      //Then
      expect(spySave).toHaveBeenCalled();
    });
    it('should rethrow error when error occurs', async () => {
      //When
      const mockGetCaseData = draftStoreService.getCaseDataFromStore as jest.Mock;
      mockGetCaseData.mockImplementation(async () => {
        throw new Error(TestMessages.REDIS_FAILURE);
      });
      //Then
      await expect(saveMediation(claimId, {option: YesNo.NO}, 'mediationDisagreement')).rejects.toThrow(TestMessages.REDIS_FAILURE);
    });

    it('writes claimant mediation onto the database draft when the flag is on', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      claim.claimantResponse = new ClaimantResponse();
      const raw = {
        draftId: 'draft-1',
        payload: claim as unknown as Record<string, unknown>,
        createdAt: '',
        updatedAt: '',
        expiresAt: '',
      };
      (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
      (getDraftResponseForCaseFromDb as jest.Mock).mockResolvedValue({rawResponse: raw});
      (updateDraftResponseInDb as jest.Mock).mockResolvedValue({rawResponse: raw});
      (draftStoreService.getCaseDataFromStore as jest.Mock).mockResolvedValue(claim);
      (draftStoreService.saveDraftClaim as jest.Mock).mockClear();
      (updateDraftResponseInDb as jest.Mock).mockClear();
      const req = {
        params: {id: '1645882162449409'},
        session: {user: {id: 'user-1'}},
      } as unknown as AppRequest;

      await saveMediationCarm('1645882162449409user-1', true, 'hasTelephoneMeditationAccessed', req);

      expect(updateDraftResponseInDb).toHaveBeenCalled();
      expect(draftStoreService.saveDraftClaim).not.toHaveBeenCalled();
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

