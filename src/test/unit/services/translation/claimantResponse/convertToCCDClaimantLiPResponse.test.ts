import {
  CCDChoosesHowToProceed,
  toCCDClaimantLiPResponse,
} from 'services/translation/claimantResponse/convertToCCDClaimantLiPResponse';
import {ClaimantResponse} from 'models/claimantResponse';
import {ChooseHowToProceed} from 'form/models/claimantResponse/chooseHowToProceed';
import {ChooseHowProceed} from 'models/chooseHowProceed';

describe('translate claimant LiP response to CCD model', () => {
  it('should translate how the claimant chooses to proceed', () => {
    //Given
    const claimantResponse = new ClaimantResponse();
    claimantResponse.chooseHowToProceed = new ChooseHowToProceed(ChooseHowProceed.REQUEST_A_CCJ);
    //When
    const result = toCCDClaimantLiPResponse(claimantResponse);
    //Then
    expect(result.applicant1ChoosesHowToProceed).toBe(CCDChoosesHowToProceed.REQUEST_A_CCJ);
  });

  it('should leave how the claimant chooses to proceed undefined when not answered', () => {
    //When
    const result = toCCDClaimantLiPResponse(new ClaimantResponse());
    //Then
    expect(result.applicant1ChoosesHowToProceed).toBeUndefined();
  });
});
