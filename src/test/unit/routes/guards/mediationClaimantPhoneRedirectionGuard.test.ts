import {Request, Response, NextFunction} from 'express';
import {Claim} from 'models/claim';
import {getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {getResponseClaimById} from 'modules/draft-store/response/responseDraftStoreService';
import {mediationClaimantPhoneRedirectionGuard} from 'routes/guards/mediationClaimantPhoneRedirectionGuard';
import {PartyPhone} from 'models/PartyPhone';
import {CaseRole} from 'form/models/caseRoles';
import {CaseState} from 'form/models/claimDetails';
import {Party} from 'models/party';

jest.mock('../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../main/modules/draft-store');
jest.mock('../../../../main/modules/draft-store/response/responseDraftStoreService', () => ({
  getResponseClaimById: jest.fn(),
}));

const mockGetCaseData = getCaseDataFromStore as jest.Mock;
const mockGetResponseClaimById = getResponseClaimById as jest.Mock;

const MOCK_RESPONSE = {redirect: jest.fn()} as unknown as Response;
const MOCK_NEXT = jest.fn() as NextFunction;

describe('mediation Claimant Phone Redirection Guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should redirect to MEDIATION CLAIMANT PHONE URL when phone is undefined', async () => {
    //Given
    const MOCK_REQUEST = {params: {id: '123'}, method: 'GET'} as unknown as Request;
    mockGetCaseData.mockImplementation(async () => {
      const claim = new Claim();
      claim.applicant1 = new Party();
      claim.caseRole = CaseRole.APPLICANTSOLICITORONE;
      claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
      return claim;
    });
    //When
    await mediationClaimantPhoneRedirectionGuard(MOCK_REQUEST, MOCK_RESPONSE, MOCK_NEXT);
    //Then
    expect(MOCK_NEXT).not.toHaveBeenCalled();
    expect(MOCK_RESPONSE.redirect).toHaveBeenCalled();

  });

  it('should call next when legacy Redis key is missing and fall back to response draft for defendant GET', async () => {
    //Given
    const MOCK_REQUEST = {params: {id: '123'}, method: 'GET'} as unknown as Request;
    const responseClaim = new Claim();
    responseClaim.caseRole = CaseRole.DEFENDANT;
    mockGetCaseData.mockImplementation(async (_key: string, doNotThrowError?: boolean) => {
      if (!doNotThrowError) {
        throw new Error('Case not found');
      }
      return new Claim();
    });
    mockGetResponseClaimById.mockResolvedValue(responseClaim);
    //When
    await mediationClaimantPhoneRedirectionGuard(MOCK_REQUEST, MOCK_RESPONSE, MOCK_NEXT);
    //Then
    expect(mockGetCaseData).toHaveBeenCalledWith(undefined, true);
    expect(mockGetResponseClaimById).toHaveBeenCalledWith(MOCK_REQUEST, '123');
    expect(MOCK_RESPONSE.redirect).not.toHaveBeenCalled();
    expect(MOCK_NEXT).toHaveBeenCalledWith();
  });

  it('should redirect to next page when is post method', async () => {
    //Given
    const MOCK_REQUEST = {params: {id: '123', method: 'POST'}} as unknown as Request;
    mockGetCaseData.mockImplementation(async () => {
      const claim = new Claim();
      claim.applicant1.partyPhone = new PartyPhone('01234567890');
      claim.caseRole = CaseRole.APPLICANTSOLICITORONE;
      return claim;
    });
    //When
    await mediationClaimantPhoneRedirectionGuard(MOCK_REQUEST, MOCK_RESPONSE, MOCK_NEXT);
    //Then
    expect(MOCK_NEXT).toHaveBeenCalled();

  });

  it('should redirect to next page when is Defendant', async () => {
    //Given
    const MOCK_REQUEST = {params: {id: '123', method: 'POST'}} as unknown as Request;
    mockGetCaseData.mockImplementation(async () => {
      const claim = new Claim();
      claim.applicant1.partyPhone = new PartyPhone('01234567890');
      claim.caseRole = CaseRole.DEFENDANT;
      return claim;
    });
    //When
    await mediationClaimantPhoneRedirectionGuard(MOCK_REQUEST, MOCK_RESPONSE, MOCK_NEXT);
    //Then
    expect(MOCK_NEXT).toHaveBeenCalled();

  });

  it('should redirect to next page when is not undefined', async () => {
    //Given
    const MOCK_REQUEST = {params: {id: '123', method: 'POST'}} as unknown as Request;
    mockGetCaseData.mockImplementation(async () => {
      const claim = new Claim();
      claim.applicant1.partyPhone = new PartyPhone('01234567890');
      claim.caseRole = CaseRole.DEFENDANT;
      return claim;
    });
    //When
    await mediationClaimantPhoneRedirectionGuard(MOCK_REQUEST, MOCK_RESPONSE, MOCK_NEXT);
    //Then
    expect(MOCK_NEXT).toHaveBeenCalled();

  });
});
