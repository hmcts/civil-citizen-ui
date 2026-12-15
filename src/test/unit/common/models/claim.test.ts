import {Claim} from 'common/models/claim';
import {
  CaseState,
  InterestClaimFromType,
  InterestEndDateType,
  SameRateInterestType,
} from 'common/form/models/claimDetails';
import {StatementOfMeans} from 'common/models/statementOfMeans';
import {YesNo} from 'common/form/models/yesNo';
import {Dependants} from 'common/form/models/statementOfMeans/dependants/dependants';
import civilClaimResponseApplicantCompany from '../../../utils/mocks/civilClaimResponseApplicantCompanyMock.json';
import civilClaimResponseApplicantIndividual from '../../../utils/mocks/civilClaimResponseApplicantIndividualMock.json';
import civilClaimResponseApplicantSoleTrader from '../../../utils/mocks/civilClaimResponseApplicantSoleTraderMock.json';
import {ResponseType} from 'common/form/models/responseType';
import {PartyType} from 'common/models/partyType';
import {PartialAdmission} from 'common/models/partialAdmission';
import {Party} from 'common/models/party';
import {HowMuchDoYouOwe} from 'common/form/models/admission/partialAdmission/howMuchDoYouOwe';
import {PaymentIntention} from 'common/form/models/admission/paymentIntention';
import {PaymentOptionType} from 'common/form/models/admission/paymentOption/paymentOptionType';
import {mockClaim} from '../../../utils/mockClaim';
import {DocumentType} from 'common/models/document/documentType';
import {GenericYesNo} from 'common/form/models/genericYesNo';
import {RejectAllOfClaim} from 'common/form/models/rejectAllOfClaim';
import {RejectAllOfClaimType} from 'common/form/models/rejectAllOfClaimType';
import {HowMuchHaveYouPaid, HowMuchHaveYouPaidParams} from 'common/form/models/admission/howMuchHaveYouPaid';
import {WhyDoYouDisagree} from 'common/form/models/admission/partialAdmission/whyDoYouDisagree';
import {Defence} from 'common/form/models/defence';
import {ClaimResponseStatus} from 'common/models/claimResponseStatus';
import {InterestClaimOptionsType} from 'common/form/models/claim/interest/interestClaimOptionsType';
import {DirectionQuestionnaire} from 'common/models/directionsQuestionnaire/directionQuestionnaire';
import {Hearing} from 'common/models/directionsQuestionnaire/hearing/hearing';
import {Address} from 'common/form/models/address';
import {FullAdmission} from 'common/models/fullAdmission';
import {Experts} from 'common/models/directionsQuestionnaire/experts/experts';
import {ExpertDetails} from 'models/directionsQuestionnaire/experts/expertDetails';
import {ExpertDetailsList} from 'common/models/directionsQuestionnaire/experts/expertDetailsList';
import {CaseProgressionHearing, CaseProgressionHearingDocuments} from 'models/caseProgression/caseProgressionHearing';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {Bundle} from 'models/caseProgression/bundles/bundle';
import {CaseRole} from 'form/models/caseRoles';
import {ClaimantResponse} from 'models/claimantResponse';
import {TransactionSchedule} from 'form/models/statementOfMeans/expensesAndIncome/transactionSchedule';
import {Mediation} from 'models/mediation/mediation';
import {CompanyTelephoneNumber} from 'form/models/mediation/companyTelephoneNumber';
import {DirectionQuestionnaireType} from 'models/directionsQuestionnaire/directionQuestionnaireType';
import {PartyDetails} from 'common/form/models/partyDetails';
import {FlightDetails} from 'common/models/flightDetails';
import {CCJRequest} from 'models/claimantResponse/ccj/ccjRequest';
import {PaidAmount} from 'models/claimantResponse/ccj/paidAmount';
import {PartyPhone} from 'common/models/PartyPhone';
import {SystemGeneratedCaseDocuments} from 'common/models/document/systemGeneratedCaseDocuments';

jest.mock('../../../../main/modules/i18n/languageService', ()=> ({
  getLanguage: jest.fn(),
}));

jest.mock('@hmcts/nodejs-logging', () => {
  const logger = {warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn()};
  return {Logger: {getLogger: () => logger}};
});
const mockLogger = require('@hmcts/nodejs-logging').Logger.getLogger();

describe('Claim suggested claimant payment option', () => {
  it.each([undefined, null])('returns no option when the claimant response is %s', claimantResponse => {
    const claim = new Claim();
    claim.claimantResponse = claimantResponse;

    expect(claim.getSuggestedPaymentIntentionOptionFromClaimant()).toBeUndefined();
  });

  it('returns no option when the response has no suggested payment intention', () => {
    const claim = new Claim();
    claim.claimantResponse = new ClaimantResponse();

    expect(claim.getSuggestedPaymentIntentionOptionFromClaimant()).toBeUndefined();
  });

  it.each(Object.values(PaymentOptionType))('preserves the saved %s option', paymentOption => {
    const claim = new Claim();
    claim.claimantResponse = new ClaimantResponse();
    claim.claimantResponse.suggestedPaymentIntention = Object.assign(new PaymentIntention(), {paymentOption});

    expect(claim.getSuggestedPaymentIntentionOptionFromClaimant()).toBe(paymentOption);
  });
});

describe('Claim isInterestEnDateUntilSubmitDate', () => {
  const claim = new Claim();
  it('should return undefined', () => {
    //When
    const result = claim.isInterestEndDateUntilSubmitDate();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true', () => {
    //Given
    claim.interest = {
      interestEndDate: InterestEndDateType.UNTIL_CLAIM_SUBMIT_DATE,
    };
    //When
    const result = claim.isInterestEndDateUntilSubmitDate();
    //Then
    expect(result).toBeTruthy;
  });
  it('should return false', () => {
    //Given
    claim.interest = {
      interestEndDate: InterestEndDateType.UNTIL_SETTLED_OR_JUDGEMENT_MADE,
    };
    //When
    const result = claim.isInterestEndDateUntilSubmitDate();
    //Then
    expect(result).toBeFalsy();
  });
});
describe('Claim isInterestFromClaimSubmitDate', () => {
  const claim = new Claim();
  it('should return undefined', () => {
    //When
    const result = claim.isInterestFromClaimSubmitDate();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true', () => {
    //Given
    claim.interest = {interestClaimFrom: InterestClaimFromType.FROM_CLAIM_SUBMIT_DATE};
    //When
    const result = claim.isInterestFromClaimSubmitDate();
    //Then
    expect(result).toBeTruthy();
  });

  it('should return false', () => {
    //Given
    claim.interest = {interestClaimFrom: InterestClaimFromType.FROM_A_SPECIFIC_DATE};
    //When
    const result = claim.isInterestFromClaimSubmitDate();
    //Then
    expect(result).toBeFalsy();
  });
});

describe('Claim isInterestFromASpecificDate', () => {
  const claim = new Claim();
  it('should return undefined', () => {
    //When
    const result = claim.isInterestFromASpecificDate();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true', () => {
    //Given
    claim.interest = {interestClaimFrom: InterestClaimFromType.FROM_A_SPECIFIC_DATE};
    //When
    const result = claim.isInterestFromASpecificDate();
    //Then
    expect(result).toBeTruthy;
  });
  it('should return false', () => {
    //Given
    claim.interest = {interestClaimFrom: InterestClaimFromType.FROM_CLAIM_SUBMIT_DATE};
    //When
    const result = claim.isInterestFromASpecificDate();
    //Then
    expect(result).toBeFalsy();
  });
});

describe('Claim isInterestClaimOptionsSameRateInterest', () => {
  const claim = new Claim();
  it('should return undefined', () => {
    //When
    const result = claim.isInterestClaimOptionsSameRateInterest();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true', () => {
    //Given
    claim.interest = {interestClaimOptions: InterestClaimOptionsType.SAME_RATE_INTEREST};
    //When
    const result = claim.isInterestClaimOptionsSameRateInterest();
    //Then
    expect(result).toBeTruthy;
  });
  it('should return false', () => {
    //Given
    claim.interest = {interestClaimOptions: InterestClaimOptionsType.BREAK_DOWN_INTEREST};
    //When
    const result = claim.isInterestClaimOptionsSameRateInterest();
    //Then
    expect(result).toBeFalsy();
  });
});

describe('Claim isSameRateTypeEightPercent', () => {
  const claim = new Claim();
  it('should return undefined', () => {
    //When
    const result = claim.isSameRateTypeEightPercent();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true', () => {
    //Given
    claim.interest = {sameRateInterestSelection: {sameRateInterestType: SameRateInterestType.SAME_RATE_INTEREST_8_PC}};
    //When
    const result = claim.isSameRateTypeEightPercent();
    //Then
    expect(result).toBeTruthy;
  });
  it('should return false', () => {
    //Given
    claim.interest = {sameRateInterestSelection: {sameRateInterestType: SameRateInterestType.SAME_RATE_INTEREST_DIFFERENT_RATE}};
    //When
    const result = claim.isSameRateTypeEightPercent();
    //Then
    expect(result).toBeFalsy();
  });
});

describe('Claim isDefendantDisabled', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isDefendantDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty statementOfMeans', () => {
    //Given
    claim.statementOfMeans = new StatementOfMeans();
    //When
    const result = claim.isDefendantDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty disability', () => {
    //Given
    claim.statementOfMeans.disability = new GenericYesNo();
    //When
    const result = claim.isDefendantDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with "no" option', () => {
    //Given
    claim.statementOfMeans.disability.option = YesNo.NO;
    //When
    const result = claim.isDefendantDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true with "yes" option', () => {
    //Given
    claim.statementOfMeans.disability.option = YesNo.YES;
    //When
    const result = claim.isDefendantDisabled();
    //Then
    expect(result).toBeTruthy;
  });
});

describe('Claim isDefendantSeverlyDisabled', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isDefendantSeverelyDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty statementOfMeans', () => {
    //Given
    claim.statementOfMeans = new StatementOfMeans();
    //When
    const result = claim.isDefendantSeverelyDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty severe disability', () => {
    //Given
    claim.statementOfMeans.severeDisability = new GenericYesNo();
    //When
    const result = claim.isDefendantSeverelyDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with "no" option', () => {
    //Given
    claim.statementOfMeans.severeDisability.option = YesNo.NO;
    //When
    const result = claim.isDefendantSeverelyDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true with "yes" option', () => {
    //Given
    claim.statementOfMeans.severeDisability.option = YesNo.YES;
    //When
    const result = claim.isDefendantSeverelyDisabled();
    //Then
    expect(result).toBeTruthy();
  });
});

describe('Claim isPartnerDisabled', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty statementOfMeans', () => {
    //Given
    claim.statementOfMeans = new StatementOfMeans();
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty partrner disability', () => {
    //Given
    claim.statementOfMeans.partnerDisability = new GenericYesNo();
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with "no" option', () => {
    //Given
    claim.statementOfMeans.partnerDisability.option = YesNo.NO;
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty cohabiting ', () => {
    //Given
    claim.statementOfMeans.cohabiting = new GenericYesNo();
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with no partner ', () => {
    //Given
    claim.statementOfMeans.cohabiting.option = YesNo.NO;
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with not disabled partner', () => {
    //Given
    claim.statementOfMeans.partnerDisability.option = YesNo.NO;
    claim.statementOfMeans.cohabiting.option = YesNo.YES;
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true with "yes" option', () => {
    //Given
    claim.statementOfMeans.partnerDisability.option = YesNo.YES;
    claim.statementOfMeans.cohabiting.option = YesNo.YES;
    //When
    const result = claim.isPartnerDisabled();
    //Then
    expect(result).toBeTruthy();
  });
});

describe('Claim isChildrenDisabled', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty statementOfMeans', () => {
    //Given
    claim.statementOfMeans = new StatementOfMeans();
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty partrner disability', () => {
    //Given
    claim.statementOfMeans.childrenDisability = new GenericYesNo();
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with undefined option', () => {
    //Given
    claim.statementOfMeans.childrenDisability.option = undefined;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with "no" option', () => {
    //Given
    claim.statementOfMeans.childrenDisability.option = YesNo.NO;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with empty Dependants', () => {
    //Given
    claim.statementOfMeans.dependants = new Dependants();
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with declared is undefined ', () => {
    //Given
    claim.statementOfMeans.dependants.declared = undefined;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with no children ', () => {
    //Given
    claim.statementOfMeans.dependants.declared = false;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return false with not disabled children ', () => {
    //Given
    claim.statementOfMeans.dependants.declared = true;
    claim.statementOfMeans.childrenDisability.option = YesNo.NO;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeFalsy();
  });
  it('should return true with "yes" option', () => {
    //Given
    claim.statementOfMeans.childrenDisability.option = YesNo.YES;
    claim.statementOfMeans.dependants.declared = true;
    //When
    const result = claim.isChildrenDisabled();
    //Then
    expect(result).toBeTruthy();
  });
});

describe('Claim get claimant and defendant names by type', () => {
  const claimCompany = Object.assign(new Claim(), JSON.parse(JSON.stringify(civilClaimResponseApplicantCompany)).case_data);
  const claimIndividual = Object.assign(new Claim(), JSON.parse(JSON.stringify(civilClaimResponseApplicantIndividual)).case_data);
  const claimSoleTrader = Object.assign(new Claim(), JSON.parse(JSON.stringify(civilClaimResponseApplicantSoleTrader)).case_data);
  it('should return claimantName for INDIVIDUAL', () => {
    //When
    const result = claimIndividual.getClaimantFullName();
    //Then
    expect(result).toBe('Mr. Jan Clark');
  });
  it('should return claimantName for COMPANY', () => {
    //When
    const result = claimCompany.getClaimantFullName();
    //Then
    expect(result).toBe('Version 1');
  });
  it('should return defendantName for INDIVIDUAL', () => {
    //When
    const result = claimIndividual.getDefendantFullName();
    //Then
    expect(result).toBe('Mr. Joe Doe');
  });
  it('should return defendantName for COMPANY', () => {
    //When
    const result = claimCompany.getDefendantFullName();
    //Then
    expect(result).toBe('Google');
  });
  it('should return claimantName for SoleTrader', () => {
    //When
    const result = claimSoleTrader.getClaimantFullName();
    //Then
    expect(result).toBe('Mr. Jan Clark T/A Test1 Trader');
  });
  it('should return defendantName for SoleTrader', () => {
    //When
    const result = claimSoleTrader.getDefendantFullName();
    //Then
    expect(result).toBe('Mr. Joe Doe T/A Test2 Trader');
  });
});

describe('Claim isFullAdmission', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isFullAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false without respondent details', () => {
    //Given
    claim.respondent1 = new Party();
    //When
    const result = claim.isFullAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with partial admission', () => {
    //Given
    claim.respondent1 = {
      responseType: ResponseType.PART_ADMISSION,
      partyDetails: {primaryAddress: new Address()},
      type: PartyType.INDIVIDUAL,
    };
    //When
    const result = claim.isFullAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with full rejection', () => {
    //Given
    claim.respondent1.responseType = ResponseType.FULL_DEFENCE;
    //When
    const result = claim.isFullAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with full admission', () => {
    //Given
    claim.respondent1.responseType = ResponseType.FULL_ADMISSION;
    //When
    const result = claim.isFullAdmission();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isPartialAdmission', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPartialAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false without respondent details', () => {
    //Given
    claim.respondent1 = new Party();
    //When
    const result = claim.isPartialAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with full admission', () => {
    //Given
    claim.respondent1 = {
      responseType: ResponseType.FULL_ADMISSION,
      partyDetails: {primaryAddress: new Address()},
      type: PartyType.INDIVIDUAL,
    };
    //When
    const result = claim.isPartialAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with full rejection', () => {
    //Given
    claim.respondent1.responseType = ResponseType.FULL_DEFENCE;
    //When
    const result = claim.isPartialAdmission();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with part admission', () => {
    //Given
    claim.respondent1.responseType = ResponseType.PART_ADMISSION;
    //When
    const result = claim.isPartialAdmission();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isFullAdmissionPaymentOptionExists', () => {
  const claim = new Claim();
  claim.fullAdmission = new FullAdmission();
  claim.fullAdmission.paymentIntention = new PaymentIntention();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isFullAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty payment option', () => {
    //Given
    claim.fullAdmission.paymentIntention.paymentOption = undefined;
    //When
    const result = claim.isFullAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with payment option', () => {
    //Given
    claim.fullAdmission.paymentIntention.paymentOption = PaymentOptionType.INSTALMENTS;
    //When
    const result = claim.isFullAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isPAPaymentOptionPayImmediately', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPAPaymentOptionPayImmediately();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty partial admission', () => {
    //Given
    claim.partialAdmission = new PartialAdmission();
    //When
    const result = claim.isPAPaymentOptionPayImmediately();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty payment intention', () => {
    //Given
    claim.partialAdmission.paymentIntention = new PaymentIntention();
    //When
    const result = claim.isPAPaymentOptionPayImmediately();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with part admit empty payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = undefined;
    //When
    const result = claim.isPAPaymentOptionPayImmediately();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = PaymentOptionType.IMMEDIATELY;
    //When
    const result = claim.isPAPaymentOptionPayImmediately();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isPAPaymentOptionInstallments', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPAPaymentOptionInstallments();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty partial admission', () => {
    //Given
    claim.partialAdmission = new PartialAdmission();
    //When
    const result = claim.isPAPaymentOptionInstallments();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty payment intention', () => {
    //Given
    claim.partialAdmission.paymentIntention = new PaymentIntention();
    //When
    const result = claim.isPAPaymentOptionInstallments();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with part admit empty payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = undefined;
    //When
    const result = claim.isPAPaymentOptionInstallments();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = PaymentOptionType.INSTALMENTS;
    //When
    const result = claim.isPAPaymentOptionInstallments();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isPAPaymentOptionByDate', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPAPaymentOptionByDate();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty partial admission', () => {
    //Given
    claim.partialAdmission = new PartialAdmission();
    //When
    const result = claim.isPAPaymentOptionByDate();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty payment intention', () => {
    //Given
    claim.partialAdmission.paymentIntention = new PaymentIntention();
    //When
    const result = claim.isPAPaymentOptionByDate();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with part admit empty payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = undefined;
    //When
    const result = claim.isPAPaymentOptionByDate();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = PaymentOptionType.BY_SET_DATE;
    //When
    const result = claim.isPAPaymentOptionByDate();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim isPartialAdmissionPaymentOptionExists', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isPartialAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty partial admission', () => {
    //Given
    claim.partialAdmission = new PartialAdmission();
    //When
    const result = claim.isPartialAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with empty payment intention', () => {
    //Given
    claim.partialAdmission.paymentIntention = new PaymentIntention();
    //When
    const result = claim.isPartialAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return false with part admit empty payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = undefined;
    //When
    const result = claim.isPartialAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(false);
  });
  it('should return true with payment option', () => {
    //Given
    claim.partialAdmission.paymentIntention.paymentOption = PaymentOptionType.IMMEDIATELY;
    //When
    const result = claim.isPartialAdmissionPaymentOptionExists();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim partialAdmissionPaymentAmount', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.partialAdmissionPaymentAmount();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return false with empty partial admission', () => {
    //Given
    claim.partialAdmission = new PartialAdmission();
    //When
    const result = claim.partialAdmissionPaymentAmount();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return false with part admit empty HowMuchDoYouOwe', () => {
    //Given
    claim.partialAdmission.howMuchDoYouOwe = new HowMuchDoYouOwe();
    //When
    const result = claim.partialAdmissionPaymentAmount();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return existing amount', () => {
    //Given
    claim.partialAdmission.howMuchDoYouOwe.amount = 55;
    //When
    const result = claim.partialAdmissionPaymentAmount();
    //Then
    expect(result).toEqual(55);
  });

  it('should return false with part admit empty HowMuchHaveYouPaid', () => {
    //Given
    claim.partialAdmission.howMuchHaveYouPaid = new HowMuchHaveYouPaid({});
    //When
    const result = claim.partialAdmissionPaidAmount();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return existing amount paid', () => {
    //Given
    const howMuchHaveYouPaid = new HowMuchHaveYouPaid(
      {
        amount: 150,
        totalClaimAmount: 1000,
        year: '2022',
        month: '2',
        day: '10',
        text: 'Some text',
      },
    );
    claim.partialAdmission.howMuchHaveYouPaid = howMuchHaveYouPaid;
    //When
    const result = claim.partialAdmissionPaidAmount();
    //Then
    expect(result).toEqual(150);
  });
});

describe('Claim Reject - Dispute', () => {
  const claim = new Claim();
  it('should be undefined with empty claim', () => {
    //When
    const result = claim.isRejectAllOfClaimDispute();
    //Then
    expect(result).toBeUndefined;
  });
  it('should return false with empty RejectAllOfClaim', () => {
    //Given
    claim.rejectAllOfClaim = new RejectAllOfClaim();
    //When
    const result = claim.isRejectAllOfClaimDispute();
    //Then
    expect(result).toBe(false);
  });

  it('should return true when RejectAllOfClaim is Dispute', () => {
    //Given
    claim.rejectAllOfClaim = new RejectAllOfClaim(
      RejectAllOfClaimType.DISPUTE,
      new HowMuchHaveYouPaid(),
      new WhyDoYouDisagree(''),
      new Defence(),
    );
    //When
    const result = claim.isRejectAllOfClaimDispute();
    //Then
    expect(result).toBe(true);
  });
});

describe('Claim Reject All', () => {
  const claim = new Claim();
  it('should return false with empty claim', () => {
    //When
    const result = claim.isRejectAllOfClaimAlreadyPaid();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return false with part admit empty RejectAllOfClaim', () => {
    //Given
    claim.rejectAllOfClaim = new RejectAllOfClaim();
    //When
    const result = claim.isRejectAllOfClaimAlreadyPaid();
    //Then
    expect(result).toBeUndefined();
  });
  it('should return existing amount when paying less', () => {
    //Given
    const howMuchHaveYouPaidParams: HowMuchHaveYouPaidParams = {
      amount: 120,
      totalClaimAmount: 1000,
      year: '2022',
      month: '2',
      day: '14',
      text: 'Some text here...',
    };
    claim.rejectAllOfClaim = new RejectAllOfClaim(
      RejectAllOfClaimType.ALREADY_PAID,
      new HowMuchHaveYouPaid(howMuchHaveYouPaidParams),
      new WhyDoYouDisagree(''),
      new Defence(),
    );
    //When
    const result = claim.isRejectAllOfClaimAlreadyPaid();
    //Then
    expect(result).toEqual(120);
    expect(ClaimResponseStatus.RC_PAID_LESS).toBe('REJECT_CLAIM_PAID_LESS_CLAIM');
  });
  it('should return existing amount when paying equal', () => {
    //Given
    const howMuchHaveYouPaidParams: HowMuchHaveYouPaidParams = {
      amount: 1000,
      totalClaimAmount: 1000,
      year: '2022',
      month: '2',
      day: '14',
      text: 'Some text here...',
    };
    claim.rejectAllOfClaim = new RejectAllOfClaim(
      RejectAllOfClaimType.ALREADY_PAID,
      new HowMuchHaveYouPaid(howMuchHaveYouPaidParams),
      new WhyDoYouDisagree(''),
      new Defence(),
    );
    //When
    const result = claim.isRejectAllOfClaimAlreadyPaid();
    //Then
    expect(result).toEqual(1000);
    expect(ClaimResponseStatus.RC_PAID_FULL).toBe('REJECT_CLAIM_PAID_FULL_CLAIM');
  });
});

describe('Documents', () => {
  const emptyDocumentDetails = {
    document_url: '',
    document_binary_url: '',
    document_filename: '',
  };
  const documentDetails = {
    document_url: 'http://dm-store:8080/documents/74bf213e-72dd-4908-9e08-72fefaed9c5c',
    document_filename: 'timeline-event-summary.pdf',
    document_binary_url: 'http://dm-store:8080/documents/74bf213e-72dd-4908-9e08-72fefaed9c5c/binary',
  };

  describe('extractDocumentId', () => {
    const claim = new Claim();
    it('should return undefined with empty claim', () => {
      //When
      const result = claim.extractDocumentId();
      //Then
      expect(result).toBeUndefined;
    });
    it('should return undefined with empty document details', () => {
      //Given
      claim.specClaimTemplateDocumentFiles = emptyDocumentDetails;
      //When
      const result = claim.extractDocumentId();
      //Then
      expect(result).toBeUndefined;
    });
    it('should return document id with existing document details  ', () => {
      //Given
      claim.specClaimTemplateDocumentFiles = documentDetails;
      //When
      const result = claim.extractDocumentId();
      //Then
      expect(result).toBe('74bf213e-72dd-4908-9e08-72fefaed9c5c');
    });
  });

  describe('generatePdfFileName', () => {
    const claim = new Claim();
    it('should return only case reference number with empty document details', () => {
      // Given
      claim.legacyCaseReference = '000MC009';
      claim.specClaimTemplateDocumentFiles = emptyDocumentDetails;
      //When
      const result = claim.generatePdfFileName();
      //Then
      expect(result).toContain('000MC009');
    });
    it('should return file name with case number and declared file name', () => {
      // Given
      claim.specClaimTemplateDocumentFiles = documentDetails;
      //When
      const result = claim.generatePdfFileName();
      //Then
      expect(result).toBe('000MC009-timeline-event-summary.pdf');
    });
  });

  describe('isSystemGeneratedCaseDocumentsAvailable', () => {

    it('should return false with empty claim', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.isSystemGeneratedCaseDocumentsAvailable();
      //Then
      expect(result).toBeFalsy();
    });
    it('should return true with proper document details', () => {
      //Given
      const claim = mockClaim;
      //When
      const result = claim.isSystemGeneratedCaseDocumentsAvailable();
      //Then
      expect(result).toBeTruthy();
    });
  });

  describe('getDocumentDetails', () => {
    it('should return undefined with empty claim', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.getDocumentDetails(DocumentType.SEALED_CLAIM);
      //Then
      expect(result).toBeUndefined;
    });
    it('should return document details  ', () => {
      //Given
      const claim = mockClaim;
      //When
      const result = claim.getDocumentDetails(DocumentType.SEALED_CLAIM);
      //Then
      expect(result).toBe(mockClaim.systemGeneratedCaseDocuments[0].value);
    });

    it('should return document details for directions questionnaire ', () => {
      //Given
      const claim = mockClaim;
      //When
      const result = claim.getDocumentDetails(DocumentType.DIRECTIONS_QUESTIONNAIRE, DirectionQuestionnaireType.CLAIMANT);
      //Then
      expect(result).toBe(mockClaim.systemGeneratedCaseDocuments[3].value);
    });

    it('should return document details for Default judgment ', () => {
      //Given
      const claim = mockClaim;
      //When
      const result = claim.getDocumentDetails(DocumentType.DEFAULT_JUDGMENT_DEFENDANT1);
      //Then
      expect(result).toBe(mockClaim.defaultJudgmentDocuments[0].value);
    });
  });

  describe('getDocumentDetailsList', () => {
    it('should return undefined with empty claim', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.getDocumentDetailsList(DocumentType.ORDER_NOTICE_TRANSLATED_DOCUMENT);
      //Then
      expect(result).toBeUndefined;
    });

    it('should return document details list', () => {
      //Given
      const claim = mockClaim;
      //When
      const result = claim.getDocumentDetailsList(DocumentType.ORDER_NOTICE_TRANSLATED_DOCUMENT);
      //Then
      expect(result).toStrictEqual([mockClaim.systemGeneratedCaseDocuments[4], mockClaim.systemGeneratedCaseDocuments[5]]);
    });
  });

  describe('isDefendantNotResponded', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isDefendantNotResponded();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with other case states', () => {
      //Given
      claim.ccdState = CaseState.PENDING_CASE_ISSUED;
      //When
      const result = claim.isDefendantNotResponded();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state AWAITING_RESPONDENT_ACKNOWLEDGEMENT', () => {
      //Given
      claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
      //When
      const result = claim.isDefendantNotResponded();
      //Then
      expect(result).toBe(true);
    });
    it('should return false with case state JUDGMENT_REQUESTED when judgment buffer is disabled', () => {
      //Given
      claim.ccdState = CaseState.JUDGMENT_REQUESTED;
      //When
      const result = claim.isDefendantNotResponded();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state JUDGMENT_REQUESTED when judgment buffer is enabled', () => {
      //Given
      claim.ccdState = CaseState.JUDGMENT_REQUESTED;
      //When
      const result = claim.isDefendantNotResponded(true);
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isJudgmentRequested', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isJudgmentRequested();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with other case states', () => {
      //Given
      claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
      //When
      const result = claim.isJudgmentRequested();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state JUDGMENT_REQUESTED', () => {
      //Given
      claim.ccdState = CaseState.JUDGMENT_REQUESTED;
      //When
      const result = claim.isJudgmentRequested();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isAwaitingDefendantResponse', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isAwaitingDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with other case states', () => {
      //Given
      claim.ccdState = CaseState.PENDING_CASE_ISSUED;
      //When
      const result = claim.isAwaitingDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state AWAITING_RESPONDENT_ACKNOWLEDGEMENT', () => {
      //Given
      claim.ccdState = CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT;
      //When
      const result = claim.isAwaitingDefendantResponse();
      //Then
      expect(result).toBe(true);
    });
    it('should return false with case state JUDGMENT_REQUESTED when judgment buffer is disabled', () => {
      //Given
      claim.ccdState = CaseState.JUDGMENT_REQUESTED;
      //When
      const result = claim.isAwaitingDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state JUDGMENT_REQUESTED when judgment buffer is enabled', () => {
      //Given
      claim.ccdState = CaseState.JUDGMENT_REQUESTED;
      //When
      const result = claim.isAwaitingDefendantResponse(true);
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isPartialAdmissionPaid', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isPartialAdmissionPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with other responses type', () => {
      //Given
      claim.respondent1 = {
        responseType: ResponseType.FULL_DEFENCE,
      };
      //When
      const result = claim.isPartialAdmissionPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty partial admission', () => {
      //Given
      claim.respondent1 = {
        responseType: ResponseType.PART_ADMISSION,
      };
      claim.partialAdmission = new PartialAdmission();
      //When
      const result = claim.isPartialAdmissionPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state Partial Admission and already paid', () => {
      //Given
      claim.partialAdmission.alreadyPaid = new GenericYesNo(YesNo.YES);
      //When
      const result = claim.isPartialAdmissionPaid();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isPartialAdmissionNotPaid', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isPartialAdmissionNotPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with other responses type', () => {
      //Given
      claim.respondent1 = {
        responseType: ResponseType.FULL_DEFENCE,
      };
      //When
      const result = claim.isPartialAdmissionNotPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty partial admission', () => {
      //Given
      claim.respondent1 = {
        responseType: ResponseType.PART_ADMISSION,
      };
      claim.partialAdmission = new PartialAdmission();
      //When
      const result = claim.isPartialAdmissionPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with case state Partial Admission and not paid', () => {
      //Given
      claim.partialAdmission.alreadyPaid = new GenericYesNo(YesNo.NO);
      //When
      const result = claim.isPartialAdmissionNotPaid();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('hasClaimantConfirmedDefendantPaid', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantConfirmedDefendantPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return false when not confirmed', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasDefendantPaidYou: {option: YesNo.NO}};
      //When
      const result = claim.hasClaimantConfirmedDefendantPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return true if accepted', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasDefendantPaidYou: {option: YesNo.YES}};
      //When
      const result = claim.hasClaimantConfirmedDefendantPaid();
      //Then
      expect(result).toBe(true);
    });

  });

  describe('hasClaimantRejectedDefendantPaid', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantRejectedDefendantPaid();
      //Then
      expect(result).toBe(false);
    });
    it('should return true when not confirmed', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasDefendantPaidYou: {option: YesNo.NO}};
      //When
      const result = claim.hasClaimantRejectedDefendantPaid();
      //Then
      expect(result).toBe(true);
    });
    it('should return false if accepted', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasDefendantPaidYou: {option: YesNo.YES}};
      //When
      const result = claim.hasClaimantRejectedDefendantPaid();
      //Then
      expect(result).toBe(false);
    });
  });

  describe('hasClaimantRejectedPartAdmitPayment', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantRejectedPartAdmitPayment();
      //Then
      expect(result).toBe(false);
    });
    it('should return true when not accepted', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasPartPaymentBeenAccepted: {option: YesNo.NO}};
      //When
      const result = claim.hasClaimantRejectedPartAdmitPayment();
      //Then
      expect(result).toBe(true);
    });
    it('should return false if accepted', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{hasPartPaymentBeenAccepted: {option: YesNo.YES}};
      //When
      const result = claim.hasClaimantRejectedPartAdmitPayment();
      //Then
      expect(result).toBe(false);
    });
  });

  describe('Claim getPaidAmount', () => {
    const claim = new Claim();
    it('should return undefined with empty claim', () => {
      //When
      const result = claim.getPaidAmount();
      //Then
      expect(result).toBeUndefined();
    });
    it('should return undefined with different states', () => {
      //Given
      claim.rejectAllOfClaim = new RejectAllOfClaim(RejectAllOfClaimType.DISPUTE);
      claim.respondent1 = {
        responseType: ResponseType.FULL_DEFENCE,
      };
      //When
      const result = claim.getPaidAmount();
      //Then
      expect(result).toBeUndefined();
    });
    it('should return partialAdmission paid amount', () => {
      //Given
      claim.respondent1 = {
        responseType: ResponseType.PART_ADMISSION,
      };
      claim.partialAdmission = new PartialAdmission();
      claim.partialAdmission.alreadyPaid = new GenericYesNo(YesNo.YES);
      claim.partialAdmission.howMuchHaveYouPaid = new HowMuchHaveYouPaid(
        {
          amount: 150,
          totalClaimAmount: 1000,
          year: '2022',
          month: '2',
          day: '10',
          text: 'Some text',
        },
      );

      //When
      const result = claim.getPaidAmount();
      //Then
      expect(result).toBe(150);
    });
    it('should return reject all of claim amount', () => {
      //Given
      claim.rejectAllOfClaim = new RejectAllOfClaim(
        RejectAllOfClaimType.ALREADY_PAID,
        new HowMuchHaveYouPaid({
          amount: 180,
          totalClaimAmount: 1000,
          year: '2022',
          month: '2',
          day: '10',
          text: 'Some text',
        }),
        new WhyDoYouDisagree(''),
        new Defence(),
      );
      //When
      const result = claim.getPaidAmount();
      //Then
      expect(result).toEqual(180);
    });
  });

  describe('isBusiness', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isBusiness();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with individual type', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.INDIVIDUAL;
      //When
      const result = claim.isBusiness();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with sole trader', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.SOLE_TRADER;
      //When
      const result = claim.isBusiness();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with company type', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.COMPANY;
      //When
      const result = claim.isBusiness();
      //Then
      expect(result).toBe(true);
    });
    it('should return true with organisation trader', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.ORGANISATION;
      //When
      const result = claim.isBusiness();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isCompany', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isCompany();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with company type', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.COMPANY;
      //When
      const result = claim.isCompany();
      //Then
      expect(result).toBe(true);
    });
  });
  describe('isOrganisation', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isOrganisation();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with company type', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.ORGANISATION;
      //When
      const result = claim.isOrganisation();
      //Then
      expect(result).toBe(true);
    });
  });
  describe('isDefendantDetailsCompleted', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isDefendantDetailsCompleted();
      //Then
      expect(result).toBe(false);
    });
    it('should return true', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.COMPANY;
      claim.respondent1.partyDetails = new PartyDetails({
        partyName: 'Test Company',
        primaryAddress: 'test',
      });
      claim.delayedFlight = new GenericYesNo(YesNo.NO);
      //When
      const result = claim.isDefendantDetailsCompleted();
      //Then
      expect(result).toBe(true);
    });
    it('should return true', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.COMPANY;
      claim.respondent1.partyDetails = new PartyDetails({
        partyName: 'Test Company',
        primaryAddress: 'test',
      });
      claim.delayedFlight = new GenericYesNo(YesNo.YES);
      claim.flightDetails = new FlightDetails('test', '123', '1', '1', '2023');
      //When
      const result = claim.isDefendantDetailsCompleted();
      //Then
      expect(result).toBe(true);
    });
    it('should return true', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.type = PartyType.ORGANISATION;
      claim.respondent1.partyDetails = new PartyDetails({
        partyName: 'Test Company',
        primaryAddress: 'test',
      });
      claim.delayedFlight = new GenericYesNo(YesNo.YES);
      claim.flightDetails = new FlightDetails('test', '123', '1', '1', '2023');
      //When
      const result = claim.isDefendantDetailsCompleted();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isAirlineComplete', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isAirlineComplete();
      //Then
      expect(result).toBe(false);
    });
    it('should return true when NO', () => {
      //Given
      claim.delayedFlight = new GenericYesNo(YesNo.NO);
      //When
      const result = claim.isAirlineComplete();
      //Then
      expect(result).toBe(true);
    });
    it('should return false when YES and no details', () => {
      //Given
      claim.delayedFlight = new GenericYesNo(YesNo.YES);
      //When
      const result = claim.isAirlineComplete();
      //Then
      expect(result).toBe(false);
    });
    it('should return true when YES and has details', () => {
      //Given
      claim.delayedFlight = new GenericYesNo(YesNo.YES);
      claim.flightDetails = new FlightDetails('test','123', '1', '2023', '1');
      //When
      const result = claim.isAirlineComplete();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('Claim formattedTotalClaimAmount', () => {
    const claim = new Claim();
    it('should return empty string', () => {
      //When
      const result = claim.formattedTotalClaimAmount();
      //Then
      expect(result).toBe('');
    });
    it('should return formatted amount', () => {
      //Given
      claim.totalClaimAmount = 1000;
      //When
      const result = claim.formattedTotalClaimAmount();
      //Then
      expect(result).toBe('£1,000.00');
    });
  });

  describe('hasSupportRequiredList', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasSupportRequiredList;
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty directionQuestionnaire', () => {
      //Given
      claim.directionQuestionnaire = new DirectionQuestionnaire();
      //When
      const result = claim.hasSupportRequiredList;
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty hearing', () => {
      //Given
      claim.directionQuestionnaire.hearing = new Hearing();
      //When
      const result = claim.hasSupportRequiredList;
      //Then
      expect(result).toBe(false);
    });
    it('should return true with details', () => {
      //Given
      claim.directionQuestionnaire.hearing.supportRequiredList = {option: YesNo.YES};
      //When
      const result = claim.hasSupportRequiredList;
      //Then
      expect(result).toBe(true);
    });
  });

  describe('isSupportRequiredDetailsAvailable', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.isSupportRequiredDetailsAvailable;
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty directionQuestionnaire', () => {
      //Given
      claim.directionQuestionnaire = new DirectionQuestionnaire();
      //When
      const result = claim.isSupportRequiredDetailsAvailable;
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty hearing', () => {
      //Given
      claim.directionQuestionnaire.hearing = new Hearing();
      //When
      const result = claim.isSupportRequiredDetailsAvailable;
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty items', () => {
      //Given
      claim.directionQuestionnaire.hearing.supportRequiredList = {
        option: YesNo.YES,
        items: [],
      };
      //When
      const result = claim.isSupportRequiredDetailsAvailable;
      //Then
      expect(result).toBe(false);
    });
    it('should return true with item details', () => {
      //Given
      claim.directionQuestionnaire.hearing.supportRequiredList = {
        option: YesNo.YES,
        items: [{
          fullName: 'John Doe',
        }],
      };
      //When
      const result = claim.isSupportRequiredDetailsAvailable;
      //Then
      expect(result).toBe(true);
    });
  });
  describe('Identify if its a SMALL or FAST_TRACK claim', () => {
    const claim = new Claim();
    it('Its a small claim', () => {
      //Given
      claim.totalClaimAmount = 10000;
      //when Then
      expect(claim.isFastTrackClaim).toBe(false);
    });
    it('Its a fast track claim', () => {
      //Given
      claim.totalClaimAmount = 11000;
      //when Then
      expect(claim.isFastTrackClaim).toBe(true);
    });
  });
  describe('hasExpertDetails', () => {
    let claim: Claim;
    beforeEach(() => {
      claim = new Claim;
      claim.directionQuestionnaire = new DirectionQuestionnaire();
      claim.directionQuestionnaire.experts = new Experts();

    });
    it('should return true when expert evidence is yes and expert detail list is not empty', () => {
      //Given
      claim.directionQuestionnaire.experts.expertEvidence = new GenericYesNo(YesNo.YES);
      claim.directionQuestionnaire.experts.expertDetailsList = new ExpertDetailsList([new ExpertDetails('John', 'Smith')]);
      //Then
      expect(claim.hasExpertDetails()).toBeTruthy();
    });
    it('should return false when expert evidence is yes but expert details list is empty', () => {
      //Given
      claim.directionQuestionnaire.experts.expertEvidence = new GenericYesNo(YesNo.YES);
      //Then
      expect(claim.hasExpertDetails()).toBeFalsy();
    });
    it('should return false when expert evidence is no', () => {
      //Given
      claim.directionQuestionnaire.experts.expertEvidence = new GenericYesNo(YesNo.NO);
      //Then
      expect(claim.hasExpertDetails()).toBeFalsy();
    });
    it('should return false when claim is empty', () => {
      //Given
      claim = new Claim();
      //Then
      expect(claim.hasExpertDetails()).toBeFalsy();
    });
  });

  describe('test of method hasCaseProgressionHearingDocuments', () => {
    it('should return true when have hasCaseProgressionHearingDocuments', () => {
      //Given
      const caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, null, null);
      const claim = new Claim();
      claim.caseProgressionHearing = caseProgressionHearing;
      //Then
      expect(claim.hasCaseProgressionHearingDocuments()).toBeTruthy();
    });
    it('should return false when have hasCaseProgressionHearingDocuments', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.hasCaseProgressionHearingDocuments()).toBeFalsy();
    });
    it('should return formatted date 3 weeks prior from 22', () => {
      //Given
      const caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, new Date(2023, 0, 22), null);
      const claim = new Claim();
      claim.caseProgressionHearing = caseProgressionHearing;
      //Then
      expect('1 January 2023').toEqual(claim.bundleStitchingDeadline);
    });
  });

  describe('test of method threeWeeksBeforeHearingDate', () => {
    const claim = new Claim();

    it('should return formatted date 3 weeks prior to 29 July 2023', () => {
      //Given
      const expectedDate = '8 July 2023';
      claim.caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, new Date(2023, 6, 29), null);
      //When
      const actualDate = claim.threeWeeksBeforeHearingDateString();
      //Then
      expect(expectedDate).toEqual(actualDate);
    });
    it('bundleStitchingDeadline method should return formatted date 3 weeks prior to 2 July 2023', () => {
      //Given
      const expectedDate = '11 June 2023';
      claim.caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, new Date(2023, 6, 2), null);
      //When
      const actualDate = claim.bundleStitchingDeadline;
      //Then
      expect(expectedDate).toEqual(actualDate);
    });
    it('finalisingTrialArrangementsDeadline method should return formatted date 3 weeks prior to 9 July 2023', () => {
      //Given
      const expectedDate = '18 June 2023';
      claim.caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, new Date(2023, 6, 9), null);
      //When
      const actualDate = claim.finalisingTrialArrangementsDeadline;
      //Then
      expect(expectedDate).toEqual(actualDate);
    });
  });

  describe('test of method fourWeeksBeforeHearingDate', () => {
    const claim = new Claim();

    it('should return formatted date 4 weeks prior to 29 July 2023', () => {
      //Given
      const expectedDate = '1 July 2023';
      claim.caseProgressionHearing = new CaseProgressionHearing([getCaseProgressionDocuments()], null, new Date(2023, 6, 29), null);
      //When
      const actualDate = claim.fourWeeksBeforeHearingDateString();
      //Then
      expect(expectedDate).toEqual(actualDate);
    });
  });

  describe('test of method isSixWeeksOrLessFromTrial', () => {
    const claim = new Claim();

    it('should return true if a date is exactly six weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 6 * 7 * 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksFromTrial).toBeTruthy();
    });

    it('should return true if a date is less than six weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 6 * 7 * 24 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksOrLessFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksOrLessFromTrial).toBeTruthy();
    });

    it('should return false if a date is more than six weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 6 * 7 * 24 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksOrLessFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksOrLessFromTrial).toBeFalsy();
    });

    it('should return true if a date is exactly three weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 3 * 7 * 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksFromTrial).toBeTruthy();
    });

    it('should return false if a date is less than three weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 3 * 7 * 24 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksOrLessFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksOrLessFromTrial).toBeFalsy();
    });

    it('should return true if a date is more than three weeks from trial', () => {
      //Given
      const trialDateTime = new Date(Date.now() + 3 * 7 * 24 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000).setHours(0,0,0,0);
      const trialDate = new Date(trialDateTime);
      claim.caseProgressionHearing = new CaseProgressionHearing([], null, trialDate, null);
      //When
      const isSixWeeksOrLessFromTrial = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(isSixWeeksOrLessFromTrial).toBeTruthy();
    });
  });

  describe('test formatted case reference number', () => {
    it('should return formatted case reference number', () => {
      //Given
      const claim = new Claim();
      const claimId = '1694412283955256';
      //when
      const newClaimId = claim.getFormattedCaseReferenceNumber(claimId);
      //then
      expect(newClaimId).toEqual('1694-4122-8395-5256');
    });
  });

  describe('test of method isClaimant', () => {
    const claim = new Claim();

    it('should return true when APPLICANTSOLICITORONE', () => {
      //Given
      claim.caseRole = CaseRole.APPLICANTSOLICITORONE;
      //When
      const isClaimant = claim.isClaimant();
      //Then
      expect(isClaimant).toBeTruthy();
    });
    it('should return true when CLAIMANT', () => {
      //Given
      claim.caseRole = CaseRole.CLAIMANT;
      //When
      const isClaimant = claim.isClaimant();
      //Then
      expect(isClaimant).toBeTruthy();
    });

    it('should return false when is not APPLICANTSOLICITORONE', () => {
      //Given
      claim.caseRole = CaseRole.RESPONDENTSOLICITORTWO;
      //When
      const isClaimant = claim.isClaimant();
      //Then
      expect(isClaimant).toBeFalsy();
    });
  });

  describe('Test of method hasClaimantSettleTheClaimForDefendantPartlyPaidAmount', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantSettleTheClaimForDefendantPartlyPaidAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty claimantResponse', () => {
      //Given
      claim.claimantResponse = new ClaimantResponse();
      //When
      const result = claim.hasClaimantSettleTheClaimForDefendantPartlyPaidAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with hasPartPaymentBeenAccepte is NO', () => {
      //Given
      claim.claimantResponse.hasPartPaymentBeenAccepted = {option: YesNo.NO};
      //When
      const result = claim.hasClaimantSettleTheClaimForDefendantPartlyPaidAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with "yes" option', () => {
      //Given
      claim.claimantResponse.hasPartPaymentBeenAccepted = {option: YesNo.YES};
      //When
      const result = claim.hasClaimantSettleTheClaimForDefendantPartlyPaidAmount();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('Test of method hasClaimantRejectedDefendantAdmittedAmount', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantRejectedDefendantAdmittedAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty claimantResponse', () => {
      //Given
      claim.claimantResponse = new ClaimantResponse();
      //When
      const result = claim.hasClaimantRejectedDefendantAdmittedAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with hasPartAdmittedBeenAccepted is YES', () => {
      //Given
      claim.claimantResponse.hasPartAdmittedBeenAccepted = {option: YesNo.YES};
      //When
      const result = claim.hasClaimantRejectedDefendantAdmittedAmount();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with "no" option', () => {
      //Given
      claim.claimantResponse.hasPartAdmittedBeenAccepted = {option: YesNo.NO};
      //When
      const result = claim.hasClaimantRejectedDefendantAdmittedAmount();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('Test of method hasClaimantRejectedDefendantResponse', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantRejectedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty claimantResponse', () => {
      //Given
      claim.claimantResponse = new ClaimantResponse();
      //When
      const result = claim.hasClaimantRejectedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with hasFullDefenceStatesPaidClaimSettled is YES', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {option: YesNo.YES};
      //When
      const result = claim.hasClaimantRejectedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with "no" option', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {option: YesNo.NO};
      //When
      const result = claim.hasClaimantRejectedDefendantResponse();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('Test of method hasClaimantAcceptedDefendantResponse', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantAcceptedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with empty claimantResponse', () => {
      //Given
      claim.claimantResponse = new ClaimantResponse();
      //When
      const result = claim.hasClaimantAcceptedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return false with hasClaimantAcceptedDefendantResponse is No', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {option: YesNo.NO};
      //When
      const result = claim.hasClaimantAcceptedDefendantResponse();
      //Then
      expect(result).toBe(false);
    });
    it('should return true with "YES" option', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {option: YesNo.YES};
      //When
      const result = claim.hasClaimantAcceptedDefendantResponse();
      //Then
      expect(result).toBe(true);
    });
  });

  function getCaseProgressionDocuments() {
    const caseProgressionHearingDocuments = new CaseProgressionHearingDocuments();
    caseProgressionHearingDocuments.id = '1221';
    caseProgressionHearingDocuments.value = {
      'createdBy': 'Civil',
      'documentLink': {
        'document_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab6',
        'document_filename': 'hearing_small_claim_000MC110.pdf',
        'document_binary_url': 'http://dm-store:8080/documents/e9fd1e10-baf2-4d95-bc79-bdeb9f3a2ab6/binary',
      },
      'documentName': 'hearing_small_claim_000MC110.pdf',
      'documentSize': 56461,
      documentType: DocumentType.HEARING_FORM,
      createdDatetime: new Date('2022-06-21T14:15:19'),
    };
    return caseProgressionHearingDocuments;
  }
  describe('test of method isBundleStitched', () => {
    it('should return true when bundle is stitched', () => {
      //Given
      const caseProgression = new CaseProgression();
      caseProgression.caseBundles = [new Bundle('title', {document_filename: 'name', document_url: 'url', document_binary_url: 'binary_url'})];
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //Then
      expect(claim.isBundleStitched()).toBeTruthy();
    });
    it('should return false when bundle present, but document not yet stitched.', () => {
      //Given
      const caseProgression = new CaseProgression();
      caseProgression.caseBundles = [new Bundle('title')];
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //Then
      expect(claim.isBundleStitched()).toBeFalsy();
    });
    it('should return false when no bundle present.', () => {
      //Given
      const caseProgression = new CaseProgression();
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //Then
      expect(claim.isBundleStitched()).toBeFalsy();
    });
  });
  describe('test of method lastBundleCreatedDate', () => {
    it('should return latest createdOn date in the bundles', () => {
      //Given
      const caseProgression = new CaseProgression();
      const document = {document_filename: 'name', document_url: 'url', document_binary_url: 'binary_url'};
      const oldestDate = new Date('01-01-2023');
      const middleDate = new Date('02-01-2023');
      const newestDate = new Date('03-01-2023');
      caseProgression.caseBundles = [new Bundle('title', document, middleDate), new Bundle('title', document, newestDate), new Bundle('title', document, oldestDate)];
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //when
      const dateActual = claim.lastBundleCreatedDate();

      //Then
      expect(dateActual).toStrictEqual(newestDate);
    });
    it('should return latest createdOn in bundles, when some bundles do not have dates', () => {
      //Given
      const caseProgression = new CaseProgression();
      const document = {document_filename: 'name', document_url: 'url', document_binary_url: 'binary_url'};
      const oldestDate = new Date('01-01-2023');
      const middleDate = new Date('02-01-2023');
      const newestDate = new Date('03-01-2023');
      caseProgression.caseBundles = [new Bundle('title', document), new Bundle('title', document, middleDate), new Bundle('title', document, newestDate), new Bundle('title', document, oldestDate), new Bundle('title', document)];
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //when
      const dateActual = claim.lastBundleCreatedDate();

      //Then
      expect(dateActual).toStrictEqual(newestDate);
    });
    it('should return undefined when no date present', () => {
      //Given
      const caseProgression = new CaseProgression();
      caseProgression.caseBundles = [new Bundle('title')];
      const claim = new Claim();
      claim.caseProgression = caseProgression;
      //when
      const dateActual = claim.lastBundleCreatedDate();

      //Then
      expect(dateActual).toBeUndefined();
    });
  });
  describe('Test of method hasDefendantCompletedPaymentIntention', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasDefendantCompletedPaymentIntention();
      //Then
      expect(result).toBeUndefined();
    });
    it('should return true with partialAdmission by installment', () => {
      //Given
      claim.partialAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.INSTALMENTS,
          repaymentPlan: {paymentAmount: 50, repaymentFrequency: TransactionSchedule.WEEK, firstRepaymentDate: new Date(Date.now())}},
      };
    });
    it('should return true with fullAdmission by installment', () => {
      //Given
      claim.fullAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.INSTALMENTS,
          repaymentPlan: {paymentAmount: 50, repaymentFrequency: TransactionSchedule.MONTH, firstRepaymentDate: new Date(Date.now())}},
      };
      //When
      const result = claim.hasDefendantCompletedPaymentIntention();
      //Then
      expect(result).not.toBeNull();
    });
    it('should return true with partialAdmission by set date', () => {
      //Given
      claim.partialAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: new Date()},
      };
      //When
      const result = claim.hasDefendantCompletedPaymentIntention();
      //Then
      expect(result).not.toBeNull();
    });
    it('should return true with fullAdmission by set date', () => {
      //Given
      claim.fullAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: new Date()},
      };
      //When
      const result = claim.hasDefendantCompletedPaymentIntention();
      //Then
      expect(result).not.toBeNull();
    });
  });

  describe('isDefendantResponsePayBySetDate', () => {
    const claim = new Claim();
    it('should return undefined with empty claim', () => {
      //When
      const result = claim.isDefendantResponsePayBySetDate();
      //Then
      expect(result).toBe(false);
    });
    it('should return undefined with Full Admissions pay in installments', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.responseType = ResponseType.FULL_ADMISSION;
      claim.fullAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.INSTALMENTS, paymentDate: new Date()},
      };

      const result = claim.isDefendantResponsePayBySetDate();
      //Then
      expect(result).toBe(false);
    });

    it('should return true with Full Admissions pay by set date', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.responseType = ResponseType.FULL_ADMISSION;
      claim.fullAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: new Date()},
      };
      //When
      const result = claim.isDefendantResponsePayBySetDate();
      //Then
      expect(result).toBe(true);
    });

    it('should return undefined with Part Admissions pay in installments', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.responseType = ResponseType.PART_ADMISSION;
      claim.partialAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.INSTALMENTS, paymentDate: new Date()},
      };
      //When
      const result = claim.isDefendantResponsePayBySetDate();
      //Then
      expect(result).toBe(false);
    });

    it('should return true with Part Admissions pay by set date', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.responseType = ResponseType.PART_ADMISSION;
      claim.partialAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: new Date()},
      };
      //When
      const result = claim.isDefendantResponsePayBySetDate();
      //Then
      expect(result).toBe(true);
    });
  });

  describe('Claim getPaymentDate', () => {
    it('should return undefined with empty claim', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.getPaymentDate();
      //Then
      expect(result).toBeUndefined();
    });
    it('should return partialAdmission payment Date', () => {
      //Given
      const claim = new Claim();
      const date = new Date('02-01-2023');
      claim.partialAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: date},
      };
      //When
      const result = claim.getPaymentDate();
      //Then
      expect(result).toBe(date);
    });
    it('should return full admission payment date', () => {
      //Given
      const claim = new Claim();
      const date = new Date('04-01-2023');
      claim.fullAdmission = {
        paymentIntention: {paymentOption: PaymentOptionType.BY_SET_DATE, paymentDate: date},
      };
      //When
      const result = claim.getPaymentDate();
      //Then
      expect(result).toEqual(date);
    });
  });

  describe('Claim isDefendantAgreedForMediation', () => {
    it('should return undefined if no mediation object', () => {
      //Given
      const claim = new Claim();
      claim.mediation = undefined;
      //When
      const result = claim.isDefendantAgreedForMediation();
      //Then
      expect(result).toEqual(undefined);
    });
    it('should return false if mediation is undefined', () => {
      //Given
      const claim = new Claim();
      claim.mediation = new Mediation({}, {}, {}, {});
      //When
      const result = claim.isDefendantAgreedForMediation();
      //Then
      expect(result).toEqual(false);
    });
    it('should return true if can we use is set', () => {
      //Given
      const claim = new Claim();
      const canWeUse = {
        option: YesNo.YES,
      };
      claim.mediation = new Mediation(canWeUse, {}, {}, {});
      //When
      const result = claim.isDefendantAgreedForMediation();
      //Then
      expect(result).toEqual(true);
    });
    it('should return true if company phone number is set', () => {
      //Given
      const claim = new Claim();
      const companyTelephoneNumber = new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, undefined);
      const canWeUse = {};
      claim.mediation = new Mediation(canWeUse, {}, {}, companyTelephoneNumber);
      //When
      const result = claim.isDefendantAgreedForMediation();
      //Then
      expect(result).toEqual(true);
    });
  });

  describe('Claim isRejectionReasonCompleted', () => {
    let claim: Claim;
    beforeEach(() => {
      claim = new Claim();
      claim.claimantResponse = new ClaimantResponse();
    });

    it('should return false if no claimantResponse object', () => {
      //When
      const result = claim.claimantResponse.isRejectionReasonCompleted;
      //Then
      expect(result).toEqual(false);
    });

    it('should return false if no hasPartPaymentBeenAccepted object', () => {
      //Given
      claim.claimantResponse.hasPartPaymentBeenAccepted = undefined;
      //When
      const result = claim.claimantResponse.isRejectionReasonCompleted;
      //Then
      expect(result).toEqual(false);
    });

    it('should return true if hasPartPaymentBeenAccepted is No with reason', () => {
      //Given
      claim.claimantResponse.hasPartPaymentBeenAccepted = {
        option : YesNo.NO,
      };
      claim.claimantResponse.rejectionReason = {
        text: 'test',
      };
      //When
      const result = claim.claimantResponse.isRejectionReasonCompleted;
      //Then
      expect(result).toEqual(true);
    });

    it('should return true if hasFullDefenceStatesPaidClaimSettled is No with reason', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {
        option : YesNo.NO,
      };
      claim.claimantResponse.rejectionReason = {
        text: 'test',
      };
      //When
      const result = claim.claimantResponse.isRejectionReasonCompleted;
      //Then
      expect(result).toEqual(true);
    });

    it('should return false if hasFullDefenceStatesPaidClaimSettled is No with reason undefined', () => {
      //Given
      claim.claimantResponse.hasFullDefenceStatesPaidClaimSettled = {
        option : YesNo.NO,
      };
      claim.claimantResponse.rejectionReason = {
        text: undefined,
      };
      //When
      const result = claim.claimantResponse.isRejectionReasonCompleted;
      //Then
      expect(result).toEqual(false);
    });
  });

  describe('hasClaimantAcceptedToSettleClaim', () => {
    const claim = new Claim();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantAcceptedToSettleClaim();
      //Then
      expect(result).toBe(false);
    });
    it('should return false when not accepted', () => {
      //Given
      claim.respondent1 = new Party();
      claim.respondent1.responseType = ResponseType.FULL_DEFENCE;
      claim.applicant1PartAdmitIntentionToSettleClaimSpec = 'No';
      //When
      const result = claim.hasClaimantAcceptedToSettleClaim();
      //Then
      expect(result).toBe(false);
    });
  });

  describe('hasClaimantNotSettled', () => {
    const claim = new Claim();
    claim.claimantResponse = new ClaimantResponse();
    it('should return false with empty claim', () => {
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(false);
    });
    it('should return true when claimant intends to proceed', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.YES},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.YES},
        hasDefendantPaidYou: {option: YesNo.YES},
        hasPartAdmittedBeenAccepted: {option: YesNo.YES},
        hasPartPaymentBeenAccepted: {option: YesNo.YES},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(true);
    });
    it('should return true when claimant rejects defendant response', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.NO},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.NO},
        hasDefendantPaidYou: {option: YesNo.YES},
        hasPartAdmittedBeenAccepted: {option: YesNo.YES},
        hasPartPaymentBeenAccepted: {option: YesNo.YES},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(true);
    });
    it('should return true when claimant rejects defendant payment', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.NO},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.YES},
        hasDefendantPaidYou: {option: YesNo.NO},
        hasPartAdmittedBeenAccepted: {option: YesNo.YES},
        hasPartPaymentBeenAccepted: {option: YesNo.YES},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(true);
    });
    it('should return true when claimant rejects defendant part admit amount', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.NO},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.YES},
        hasDefendantPaidYou: {option: YesNo.YES},
        hasPartAdmittedBeenAccepted: {option: YesNo.NO},
        hasPartPaymentBeenAccepted: {option: YesNo.YES},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(true);
    });
    it('should return true when claimant rejects defendant part admit payment', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.NO},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.YES},
        hasDefendantPaidYou: {option: YesNo.YES},
        hasPartAdmittedBeenAccepted: {option: YesNo.YES},
        hasPartPaymentBeenAccepted: {option: YesNo.NO},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(true);
    });
    it('should return false when claimant rejects defendant part admit payment', () => {
      //Given
      claim.claimantResponse = <ClaimantResponse>{
        intentionToProceed: {option: YesNo.NO},
        hasFullDefenceStatesPaidClaimSettled: {option: YesNo.YES},
        hasDefendantPaidYou: {option: YesNo.YES},
        hasPartAdmittedBeenAccepted: {option: YesNo.YES},
        hasPartPaymentBeenAccepted: {option: YesNo.YES},
      };
      //When
      const result = claim.hasClaimantNotSettled();
      //Then
      expect(result).toBe(false);
    });
  });
});

describe('isCcjComplete', () => {
  const claim = new Claim();
  it('should return no when ccj not completed and state is correct', () => {
    //Given
    claim.ccdState = CaseState.PROCEEDS_IN_HERITAGE_SYSTEM;
    //When
    const result = claim.isCCJComplete();
    //Then
    expect(result).toBe(false);
  });
  it('should return yes when ccj completed and state is correct', () => {
    //Given
    claim.ccdState = CaseState.PROCEEDS_IN_HERITAGE_SYSTEM;
    claim.claimantResponse = new ClaimantResponse();
    claim.claimantResponse.ccjRequest = new CCJRequest();
    claim.claimantResponse.ccjRequest.paidAmount = new PaidAmount(YesNo.YES, 1000, 9000);
    //When
    const result = claim.isCCJComplete();
    //Then
    expect(result).toBe(true);
  });
});

describe('isCcjCompleteForJo', () => {
  it('should return true when ccj completed and state is correct', () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.All_FINAL_ORDERS_ISSUED;
    claim.claimantResponse = new ClaimantResponse();
    claim.claimantResponse.ccjRequest = new CCJRequest();
    claim.claimantResponse.ccjRequest.paidAmount = new PaidAmount(YesNo.YES, 1000, 9000);
    //When
    const result = claim.isCCJCompleteForJo();
    //Then
    expect(result).toBe(true);
  });
  it('should return false when state is correct and ccj has not been completed', () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.All_FINAL_ORDERS_ISSUED;
    claim.claimantResponse = new ClaimantResponse();
    claim.claimantResponse.ccjRequest = new CCJRequest();
    //When
    const result = claim.isCCJCompleteForJo();
    //Then
    expect(result).toBe(false);
  });
  it('should return false when ccj completed and state is incorrect', () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.PROCEEDS_IN_HERITAGE_SYSTEM;
    claim.claimantResponse = new ClaimantResponse();
    claim.claimantResponse.ccjRequest = new CCJRequest();
    claim.claimantResponse.ccjRequest.paidAmount = new PaidAmount(YesNo.YES, 1000, 9000);
    //When
    const result = claim.isCCJCompleteForJo();
    //Then
    expect(result).toBe(false);
  });
});

describe('strictNullChecks guards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const buildCaseDocument = (documentType: DocumentType, documentName = 'document.pdf') => ({
    createdBy: 'Civil',
    documentLink: {
      document_url: 'http://dm-store:8080/documents/1234',
      document_filename: documentName,
      document_binary_url: 'http://dm-store:8080/documents/1234/binary',
    },
    documentName,
    documentSize: 1234,
    documentType,
    createdDatetime: new Date('2022-06-21T14:15:19'),
  });

  describe('getRejectAllOfClaimPaidLessPaymentDate', () => {
    it('should return undefined and log a warning when rejectAllOfClaim is missing', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.getRejectAllOfClaimPaidLessPaymentDate();
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.getRejectAllOfClaimPaidLessPaymentDate] rejectAllOfClaim howMuchHaveYouPaid date missing, returning undefined');
    });

    it('should return undefined and log a warning when howMuchHaveYouPaid is missing', () => {
      //Given
      const claim = new Claim();
      claim.rejectAllOfClaim = new RejectAllOfClaim(RejectAllOfClaimType.ALREADY_PAID);
      //When
      const result = claim.getRejectAllOfClaimPaidLessPaymentDate();
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('should return the payment date without logging when present', () => {
      //Given
      const claim = new Claim();
      claim.rejectAllOfClaim = new RejectAllOfClaim(
        RejectAllOfClaimType.ALREADY_PAID,
        new HowMuchHaveYouPaid({amount: 100, totalClaimAmount: 1000, year: '2022', month: '2', day: '14', text: 'text'}),
      );
      //When
      const result = claim.getRejectAllOfClaimPaidLessPaymentDate();
      //Then
      expect(result).toEqual(new Date(2022, 1, 14));
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });
  });

  describe('getDocumentDetails', () => {
    it('should return undefined and log a warning when hearing documents do not contain a hearing form', () => {
      //Given
      const hearingDocument = new CaseProgressionHearingDocuments();
      hearingDocument.id = '1';
      hearingDocument.value = buildCaseDocument(DocumentType.SEALED_CLAIM);
      const claim = new Claim();
      claim.caseProgressionHearing = new CaseProgressionHearing([hearingDocument]);
      //When
      const result = claim.getDocumentDetails(DocumentType.HEARING_FORM);
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.getDocumentDetails] hearing notice document not found, returning undefined');
    });

    it('should return the hearing form without logging when present', () => {
      //Given
      const hearingDocument = new CaseProgressionHearingDocuments();
      hearingDocument.id = '1';
      hearingDocument.value = buildCaseDocument(DocumentType.HEARING_FORM);
      const claim = new Claim();
      claim.caseProgressionHearing = new CaseProgressionHearing([hearingDocument]);
      //When
      const result = claim.getDocumentDetails(DocumentType.HEARING_FORM);
      //Then
      expect(result).toBe(hearingDocument.value);
      expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it('should return undefined and log a warning when default judgment documents do not contain the requested type', () => {
      //Given
      const claim = new Claim();
      claim.defaultJudgmentDocuments = [{id: '1', value: buildCaseDocument(DocumentType.DEFAULT_JUDGMENT_CLAIMANT1)}] as SystemGeneratedCaseDocuments[];
      //When
      const result = claim.getDocumentDetails(DocumentType.DEFAULT_JUDGMENT_DEFENDANT1);
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.getDocumentDetails] default judgment document not found, returning undefined');
    });

    it('should return undefined for directions questionnaire when claimantOrDefendant is not provided', () => {
      //Given
      const claim = new Claim();
      claim.systemGeneratedCaseDocuments = [{id: '1', value: buildCaseDocument(DocumentType.DIRECTIONS_QUESTIONNAIRE, 'undefined_directions_questionnaire.pdf')}] as SystemGeneratedCaseDocuments[];
      //When
      const result = claim.getDocumentDetails(DocumentType.DIRECTIONS_QUESTIONNAIRE);
      //Then
      expect(result).toBeUndefined();
    });
  });

  describe('hearing date helpers', () => {
    it('threeWeeksBeforeHearingDate should return undefined and log a warning when caseProgressionHearing is missing', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.threeWeeksBeforeHearingDate();
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.threeWeeksBeforeHearingDate] hearingDate missing, returning undefined');
    });

    it('threeWeeksBeforeHearingDate should return undefined when hearingDate is missing', () => {
      //Given
      const claim = new Claim();
      claim.caseProgressionHearing = new CaseProgressionHearing([]);
      //When
      const result = claim.threeWeeksBeforeHearingDate();
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.threeWeeksBeforeHearingDate] hearingDate missing, returning undefined');
    });

    it('threeWeeksBeforeHearingDateString, bundleStitchingDeadline and finalisingTrialArrangementsDeadline should return undefined when hearingDate is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.threeWeeksBeforeHearingDateString()).toBeUndefined();
      expect(claim.bundleStitchingDeadline).toBeUndefined();
      expect(claim.finalisingTrialArrangementsDeadline).toBeUndefined();
    });

    it('fourWeeksBeforeHearingDate should return undefined and log a warning when hearingDate is missing', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.fourWeeksBeforeHearingDate();
      //Then
      expect(result).toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.fourWeeksBeforeHearingDate] hearingDate missing, returning undefined');
    });

    it('fourWeeksBeforeHearingDateString should return undefined when hearingDate is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.fourWeeksBeforeHearingDateString()).toBeUndefined();
    });

    it('isBetweenSixAndThreeWeeksBeforeHearingDate should return false and log a warning when hearingDate is missing', () => {
      //Given
      const claim = new Claim();
      //When
      const result = claim.isBetweenSixAndThreeWeeksBeforeHearingDate();
      //Then
      expect(result).toBe(false);
      expect(mockLogger.warn).toHaveBeenCalledWith('[Claim.sixWeeksBeforeHearingDate] hearingDate missing, returning undefined');
    });
  });

  describe('contact details from claimant response', () => {
    const buildApplicant = () => {
      const applicant = new Party();
      applicant.partyDetails = new PartyDetails({contactPerson: 'Jane Smith'});
      applicant.partyPhone = new PartyPhone('01234567890');
      return applicant;
    };

    it('contactNameFromClaimantResponse should fall back to applicant contact person when claimantResponse is missing', () => {
      //Given
      const claim = new Claim();
      claim.applicant1 = buildApplicant();
      //Then
      expect(claim.contactNameFromClaimantResponse).toBe('Jane Smith');
    });

    it('contactNameFromClaimantResponse should return undefined when claimantResponse and applicant1 are missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.contactNameFromClaimantResponse).toBeUndefined();
    });

    it('contactNumberFromClaimantResponse should fall back to applicant phone when claimantResponse is missing', () => {
      //Given
      const claim = new Claim();
      claim.applicant1 = buildApplicant();
      //Then
      expect(claim.contactNumberFromClaimantResponse).toBe('01234567890');
    });

    it('contactNumberFromClaimantResponse should return undefined when claimantResponse and applicant1 are missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.contactNumberFromClaimantResponse).toBeUndefined();
    });
  });

  describe('date comparisons with missing dates', () => {
    it('isResponseDateInThePast should return false when respondent1ResponseDate is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.isResponseDateInThePast()).toBe(false);
    });

    it('isResponseDateInThePast should return true when respondent1ResponseDate is in the past', () => {
      //Given
      const claim = new Claim();
      claim.respondent1ResponseDate = new Date(2020, 0, 1);
      //Then
      expect(claim.isResponseDateInThePast()).toBe(true);
    });

    it('hasApplicant1DeadlinePassed should return false when applicant1ResponseDeadline is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.hasApplicant1DeadlinePassed()).toBe(false);
    });

    it('hasApplicant1DeadlinePassed should return true when applicant1ResponseDeadline is in the past and no response', () => {
      //Given
      const claim = new Claim();
      claim.applicant1ResponseDeadline = new Date(2020, 0, 1);
      //Then
      expect(claim.hasApplicant1DeadlinePassed()).toBe(true);
    });
  });

  describe('hasExpertDetails', () => {
    it('should return false rather than undefined when directionQuestionnaire is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.hasExpertDetails()).toBe(false);
    });
  });

  describe('formattedResponseDeadline', () => {
    it('should return an empty string when respondent1ResponseDeadline is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.formattedResponseDeadline()).toBe('');
    });

    it('should format the deadline in English when no language is provided', () => {
      //Given
      const claim = new Claim();
      claim.respondent1ResponseDeadline = new Date(2022, 1, 14);
      //Then
      expect(claim.formattedResponseDeadline()).toBe('14 February 2022');
    });

    it('should format the deadline using the provided language', () => {
      //Given
      const claim = new Claim();
      claim.respondent1ResponseDeadline = new Date(2022, 1, 14);
      //Then
      expect(claim.formattedResponseDeadline('en')).toBe('14 February 2022');
    });
  });

  describe('contact details from claimant response mediation', () => {
    const buildClaimWithMediation = (mediation: Mediation) => {
      const claim = new Claim();
      claim.claimantResponse = new ClaimantResponse();
      claim.claimantResponse.mediation = mediation;
      return claim;
    };

    it('contactNameFromClaimantResponse should return the mediation contact person when company telephone option is No', () => {
      //Given
      const claim = buildClaimWithMediation(new Mediation(undefined, undefined, undefined,
        new CompanyTelephoneNumber(YesNo.NO, '07700900000', 'John Doe')));
      //Then
      expect(claim.contactNameFromClaimantResponse).toBe('John Doe');
    });

    it('contactNumberFromClaimantResponse should return the mediation phone number when company telephone option is No', () => {
      //Given
      const claim = buildClaimWithMediation(new Mediation(undefined, undefined, undefined,
        new CompanyTelephoneNumber(YesNo.NO, '07700900000', 'John Doe')));
      //Then
      expect(claim.contactNumberFromClaimantResponse).toBe('07700900000');
    });

    it('contactNumberFromClaimantResponse should return the confirmed phone number when company telephone option is Yes', () => {
      //Given
      const claim = buildClaimWithMediation(new Mediation(undefined, undefined, undefined,
        new CompanyTelephoneNumber(YesNo.YES, undefined, undefined, '07700900001')));
      //Then
      expect(claim.contactNumberFromClaimantResponse).toBe('07700900001');
    });

    it('contactNumberFromClaimantResponse should return the canWeUse phone number when there is no company telephone number', () => {
      //Given
      const claim = buildClaimWithMediation(new Mediation({option: YesNo.NO, mediationPhoneNumber: '07700900002'}));
      //Then
      expect(claim.contactNumberFromClaimantResponse).toBe('07700900002');
    });
  });

  describe('bundles with missing caseProgression', () => {
    it('lastBundleCreatedDate should return undefined when caseProgression is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.lastBundleCreatedDate()).toBeUndefined();
    });

    it('isBundleStitched should return false when caseProgression is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.isBundleStitched()).toBe(false);
    });
  });

  describe('isClaimantWantToProceed', () => {
    const buildFullDefencePaidInFullClaim = () => {
      const claim = new Claim();
      claim.totalClaimAmount = 1000;
      claim.respondent1 = {responseType: ResponseType.FULL_DEFENCE};
      claim.rejectAllOfClaim = new RejectAllOfClaim(
        RejectAllOfClaimType.ALREADY_PAID,
        new HowMuchHaveYouPaid({amount: 1000, totalClaimAmount: 1000, year: '2022', month: '2', day: '14', text: 'text'}),
      );
      claim.claimantResponse = new ClaimantResponse();
      return claim;
    };

    it('should return undefined when full defence is paid in full and the settled answer is missing', () => {
      //Given
      const claim = buildFullDefencePaidInFullClaim();
      //Then
      expect(claim.isClaimantWantToProceed()).toBeUndefined();
    });

    it('should return undefined when full defence is paid in full and claimantResponse is missing', () => {
      //Given
      const claim = buildFullDefencePaidInFullClaim();
      claim.claimantResponse = undefined;
      //Then
      expect(claim.isClaimantWantToProceed()).toBeUndefined();
    });

    it('should return the reversed answer when full defence is paid in full and the claim is settled', () => {
      //Given
      const claim = buildFullDefencePaidInFullClaim();
      const claimantResponse = new ClaimantResponse();
      claimantResponse.hasFullDefenceStatesPaidClaimSettled = new GenericYesNo(YesNo.YES);
      claim.claimantResponse = claimantResponse;
      //Then
      expect(claim.isClaimantWantToProceed()).toBe('No');
    });

    it('should return undefined when not paid in full and claimantResponse is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.isClaimantWantToProceed()).toBeUndefined();
    });

    it('should return the intention to proceed answer when not paid in full', () => {
      //Given
      const claim = new Claim();
      claim.claimantResponse = new ClaimantResponse();
      claim.claimantResponse.intentionToProceed = new GenericYesNo(YesNo.YES);
      //Then
      expect(claim.isClaimantWantToProceed()).toBe('Yes');
    });
  });

  describe('getFormattedCaseReferenceNumber', () => {
    it('should return an empty string when claimId is empty', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.getFormattedCaseReferenceNumber('')).toBe('');
    });
  });

  describe('getSuggestedPaymentIntentionOptionFromClaimant', () => {
    it('should return undefined when claimantResponse is missing', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.getSuggestedPaymentIntentionOptionFromClaimant()).toBeUndefined();
    });

    it('should return the suggested payment option when present', () => {
      //Given
      const claim = new Claim();
      claim.claimantResponse = new ClaimantResponse();
      claim.claimantResponse.suggestedPaymentIntention = new PaymentIntention();
      claim.claimantResponse.suggestedPaymentIntention.paymentOption = PaymentOptionType.BY_SET_DATE;
      //Then
      expect(claim.getSuggestedPaymentIntentionOptionFromClaimant()).toBe(PaymentOptionType.BY_SET_DATE);
    });
  });

  describe('responseStatus', () => {
    it('should return undefined when the response does not match any known status', () => {
      //Given
      const claim = new Claim();
      //Then
      expect(claim.responseStatus).toBeUndefined();
    });
  });
});
