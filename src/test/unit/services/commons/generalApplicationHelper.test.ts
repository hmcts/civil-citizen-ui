import {GaInformation, getGaRedirectionUrl, isGaOnline, isGaOnlineQM} from 'services/commons/generalApplicationHelper';
import {Claim} from 'models/claim';
import {CaseState} from 'form/models/claimDetails';
import {YesNoUpperCamelCase} from 'form/models/yesNo';
import {ClaimBilingualLanguagePreference} from 'models/claimBilingualLanguagePreference';
import {
  isCuiGaNroEnabled,
  isGaForLipsEnabled,
  isGaForLipsEnabledAndLocationWhiteListed,
} from '../../../../main/app/auth/launchdarkly/launchDarklyClient';

jest.mock('../../../../main/app/auth/launchdarkly/launchDarklyClient');

describe('General Application helper when LR is on', () => {
  it('should GA is online', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when isCaseIssuedPending', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.PENDING_CASE_ISSUED;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when defendantUserDetails is undefined and is not setted', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when isLRDefendant is undefined and is not setted', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.respondent1Represented = YesNoUpperCamelCase.YES;
    claim.defendantUserDetails = 'test';
    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when hasClaimTakenOffline', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.PROCEEDS_IN_HERITAGE_SYSTEM;
    claim.takenOfflineDate = new Date();

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when hasClaimTakenOffline', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.CASE_DISMISSED;
    claim.takenOfflineDate = new Date();

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when is not in EaCourt', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.JUDICIAL_REFERRAL;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, false, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is online when is not in EaCourt', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.JUDICIAL_REFERRAL;

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnline(claim, false, true);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is online when party is bilingual', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.JUDICIAL_REFERRAL;
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when is settled with previousCCDState undefined', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.CASE_SETTLED;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when is settled with previousCCDState', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.CASE_SETTLED;
    claim.previousCCDState = CaseState.AWAITING_APPLICANT_INTENTION;
    const expected = new GaInformation();
    expected.isGaOnline = true;
    expected.isSettledOrDiscontinuedWithPreviousCCDState = true;
    //When
    const result = isGaOnline(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

});

describe('General Application helper when Lip is on', () => {
  it('should GA is online', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is online for non EA court', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnlineQM(claim, false, true);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when isCaseIssuedPending', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.PENDING_CASE_ISSUED;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when defendantUserDetails is undefined and is not setted', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should be, GA is online when defendantUserDetails is undefined and NOC on defendant', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.respondent1Represented = YesNoUpperCamelCase.YES;
    claim.respondentSolicitorDetails = 'test';

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when isLRDefendant is undefined and is not setted', async () => {
    //Given
    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.respondent1Represented = YesNoUpperCamelCase.YES;
    claim.defendantUserDetails = 'test';
    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when hasClaimTakenOffline', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.PROCEEDS_IN_HERITAGE_SYSTEM;
    claim.takenOfflineDate = new Date();

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when hasClaimTakenOffline', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.CASE_DISMISSED;
    claim.takenOfflineDate = new Date();

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is offline when is not in EaCourt', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.JUDICIAL_REFERRAL;

    const expected = new GaInformation();
    expected.isGaOnline = false;
    //When
    const result = isGaOnlineQM(claim, false, false);

    //Then
    expect(expected).toEqual(result);
  });

  it('should GA is online when party is bilingual', async () => {
    //Given
    const claim = new Claim();
    claim.defendantUserDetails = 'test';
    claim.ccdState = CaseState.JUDICIAL_REFERRAL;
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;

    const expected = new GaInformation();
    expected.isGaOnline = true;
    //When
    const result = isGaOnlineQM(claim, true, false);

    //Then
    expect(expected).toEqual(result);
  });

});

describe('redirection url', () => {
  it.each([
    [false, [], '/case/:id/qm/information/CHANGE_CASE/GA_OFFLINE'],
    [true, [], '/case/:id/general-application/application-type?linkFrom=start'],
    [false, [{id: 'existing'}], '/case/:id/general-application/application-type?linkFrom=start'],
  ] as const)('respects GA route access during national rollout (flag %s, applications %j)', async (enabled, applications, expected) => {
    jest.mocked(isGaForLipsEnabledAndLocationWhiteListed).mockResolvedValueOnce(false);
    jest.mocked(isCuiGaNroEnabled).mockResolvedValueOnce(true);
    jest.mocked(isGaForLipsEnabled).mockResolvedValue(enabled);
    const claim = new Claim();
    claim.ccdState = CaseState.CASE_PROGRESSION;
    claim.defendantUserDetails = 'assigned';
    claim.generalApplications = [...applications];
    expect(await getGaRedirectionUrl(claim)).toBe(expected);
  });

  it('should GA is online', async () => {
    //Given
    (isGaForLipsEnabledAndLocationWhiteListed as jest.Mock).mockReturnValueOnce(true);

    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    //When
    const result = await getGaRedirectionUrl(claim, true, true);

    //Then
    expect('/case/:id/general-application/application-type?linkFrom=start&isAskMoreTime=true&isAdjournHearing=true').toEqual(result);
  });
  it('should GA is online without variables', async () => {
    //Given
    (isGaForLipsEnabledAndLocationWhiteListed as jest.Mock).mockReturnValueOnce(true);

    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    //When
    const result = await getGaRedirectionUrl(claim);

    //Then
    expect('/case/:id/general-application/application-type?linkFrom=start').toEqual(result);
  });
  it('should GA is Offline', async () => {
    //Given
    (isGaForLipsEnabledAndLocationWhiteListed as jest.Mock).mockReturnValueOnce(false);

    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';

    //When
    const result = await getGaRedirectionUrl(claim, true, true);

    //Then
    expect('/case/:id/qm/information/CHANGE_CASE/GA_OFFLINE').toEqual(result);
  });
  it('should GA is online when party is bilingual', async () => {
    //Given
    (isGaForLipsEnabledAndLocationWhiteListed as jest.Mock).mockReturnValueOnce(true);

    const claim = new Claim();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.defendantUserDetails = 'test';
    claim.claimantBilingualLanguagePreference = ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;

    //When
    const result = await getGaRedirectionUrl(claim, true, true);

    //Then
    expect('/case/:id/general-application/application-type?linkFrom=start&isAskMoreTime=true&isAdjournHearing=true').toEqual(result);
  });

});
