import * as draftStoreService from '../../../../../../main/modules/draft-store/draftStoreService';
import {
  getResponseClaimById,
  getResponseDraft,
  updateResponseDraft,
} from '../../../../../../main/modules/draft-store/response/responseDraftStoreService';
import {
  getCompanyTelephoneNumberData,
  saveCompanyTelephoneNumberData,
} from '../../../../../../main/services/features/response/mediation/companyTelephoneNumberService';
import {Claim} from '../../../../../../main/common/models/claim';
import {Mediation} from '../../../../../../main/common/models/mediation/mediation';
import {YesNo} from '../../../../../../main/common/form/models/yesNo';
import {TestMessages} from '../../../../../utils/errorMessageTestConstants';
import {CompanyTelephoneNumber} from '../../../../../../main/common/form/models/mediation/companyTelephoneNumber';
import {CaseState} from 'common/form/models/claimDetails';
import {ClaimantResponse} from 'common/models/claimantResponse';
import {Party} from 'common/models/party';
import {PartyPhone} from 'common/models/PartyPhone';
import {AppRequest} from 'common/models/AppRequest';
import {PartyDetails} from 'form/models/partyDetails';

jest.mock('../../../../../../main/modules/draft-store');
jest.mock('../../../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../../../main/modules/draft-store/response/responseDraftStoreService');

const caseId = '123';
const telephoneNumber = '0123456789';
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

describe('Mediation - Company or Organisation - Confirm telephone number Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerateRedisKey.mockReturnValue('redis-key');
  });

  describe('getCompanyTelephoneNumberData', () => {
    it('should get empty form when mediation does not exist for defendant', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(new Claim());

      const [contactPerson, form] = await getCompanyTelephoneNumberData(mockReq);

      expect(mockGetResponseClaimById).toHaveBeenCalledWith(mockReq, caseId);
      expect(form.option).toBeUndefined();
      expect(contactPerson).toBeUndefined();
    });

    it('should get empty form when mediation does not exist for Claimant Response', async () => {
      const claim = new Claim();
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);

      const [contactPerson, form] = await getCompanyTelephoneNumberData(mockReq);

      expect(mockGetResponseClaimById).not.toHaveBeenCalled();
      expect(form.option).toBeUndefined();
      expect(contactPerson).toBeUndefined();
    });

    it('should return an empty form when companyTelephoneNumber does not exist', async () => {
      const claim = new Claim();
      claim.mediation = new Mediation();
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(claim);

      const [contactPerson, form] = await getCompanyTelephoneNumberData(mockReq);

      expect(form.option).toBeUndefined();
      expect(contactPerson).toBeUndefined();
    });

    it('should return populated form when companyTelephoneNumber exists for defendant', async () => {
      const claim = new Claim();
      claim.respondent1 = new Party();
      claim.respondent1.partyDetails = new PartyDetails({});
      claim.respondent1.partyDetails.contactPerson = 'Contact';
      claim.mediation = new Mediation();
      claim.mediation.companyTelephoneNumber = new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber);
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseClaimById.mockResolvedValue(claim);

      const [contactPerson, form] = await getCompanyTelephoneNumberData(mockReq);

      expect(form.option).toBeTruthy();
      expect(form.mediationPhoneNumberConfirmation).toBe(telephoneNumber);
      expect(contactPerson).toBe('Contact');
    });

    it('should return populated form when companyTelephoneNumber exists for Claimant Response', async () => {
      const claim = new Claim();
      claim.claimantResponse = new ClaimantResponse();
      claim.claimantResponse.mediation = new Mediation();
      claim.claimantResponse.mediation.companyTelephoneNumber = new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber);
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);

      const form = (await getCompanyTelephoneNumberData(mockReq))[1];

      expect(form.option).toBeTruthy();
      expect(form.mediationPhoneNumberConfirmation).toBe(telephoneNumber);
    });

    it('should return party phone when companyTelephoneNumber does not exist for Claimant Response', async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.applicant1.partyPhone = new PartyPhone('123123123');
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);

      const form = (await getCompanyTelephoneNumberData(mockReq))[1];

      expect(form.mediationPhoneNumberConfirmation).toBe('123123123');
    });

    it('should throw error when error is thrown from store', async () => {
      mockGetCaseData.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(getCompanyTelephoneNumberData(mockReq)).rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });

  describe('saveCompanyTelephoneNumberData', () => {
    it('should save defendant data via response draft when claim has no mediation', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(new Claim()));
      mockUpdateResponseDraft.mockResolvedValue({});

      await saveCompanyTelephoneNumberData(mockReq, new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber));

      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          mediation: expect.objectContaining({
            companyTelephoneNumber: expect.objectContaining({
              option: YesNo.YES,
              mediationPhoneNumberConfirmation: telephoneNumber,
            }),
          }),
          draftClaimCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
        'draft-123',
      );
    });

    it('should save data successfully when claim exists but no mediation for Claimant Response', async () => {
      const claim = new Claim();
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      mockGetCaseData.mockResolvedValue(claim);
      mockSaveDraftClaim.mockResolvedValue(undefined);

      await saveCompanyTelephoneNumberData(mockReq, new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber));

      expect(mockSaveDraftClaim).toHaveBeenCalled();
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should throw when no response draft is found for defendant', async () => {
      mockGetCaseData.mockResolvedValue(new Claim());
      mockGetResponseDraft.mockResolvedValue(null);

      await expect(saveCompanyTelephoneNumberData(mockReq, new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber)))
        .rejects.toThrow('[companyTelephoneNumberService] no response draft found');
      expect(mockUpdateResponseDraft).not.toHaveBeenCalled();
    });

    it('should save defendant data to response draft when legacy Redis key is missing', async () => {
      mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
        if (!doNotThrowError) {
          throw new Error('Case not found...');
        }
        return new Claim();
      });
      mockGetResponseDraft.mockResolvedValue(mockDraftResult(new Claim()));
      mockUpdateResponseDraft.mockResolvedValue({});

      await saveCompanyTelephoneNumberData(mockReq, new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber));

      expect(mockGetCaseData).toHaveBeenCalledWith('redis-key', true);
      expect(mockSaveDraftClaim).not.toHaveBeenCalled();
      expect(mockUpdateResponseDraft).toHaveBeenCalledWith(
        mockReq,
        caseId,
        expect.objectContaining({
          mediation: expect.objectContaining({
            companyTelephoneNumber: expect.objectContaining({
              option: YesNo.YES,
              mediationPhoneNumberConfirmation: telephoneNumber,
            }),
          }),
        }),
        'draft-123',
      );
    });

    it('should throw an error when store throws an error', async () => {
      mockGetCaseData.mockRejectedValue(new Error(TestMessages.REDIS_FAILURE));

      await expect(saveCompanyTelephoneNumberData(mockReq, new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, telephoneNumber)))
        .rejects.toThrow(TestMessages.REDIS_FAILURE);
    });
  });
});
