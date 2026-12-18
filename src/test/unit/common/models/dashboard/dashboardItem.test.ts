import {
  DashboardClaimantItem,
  DashboardDefendantItem,
  DashboardStatusTranslationParam,
  toDraftClaimDashboardItem,
} from 'common/models/dashboard/dashboardItem';
import { translate } from 'common/models/dashboard/dashboardItem';

import config from 'config';
import {Claim} from 'models/claim';
import {Party} from 'models/party';
import {PartyDetails} from 'form/models/partyDetails';

const ocmcBaseUrl = config.get<string>('services.cmc.url');

jest.mock('../../../../../main/modules/i18n');
jest.mock('../../../../../main/modules/i18n/languageService', ()=> ({
  setLanguage: jest.fn(),
  getLanguage: jest.fn(),
}));
jest.mock('i18next', () => ({
  t: (i: string | unknown) => i,
  use: jest.fn(),
}));

describe('Dashboard Items', ()=> {
  describe('Dashboard claimant item', ()=>{
    const ocmcClaimantClaim = new DashboardClaimantItem();
    ocmcClaimantClaim.claimId = '1';
    ocmcClaimantClaim.ocmc = true;

    const ccdClaimantClaim = new DashboardClaimantItem();
    ccdClaimantClaim.claimId = '1';
    ccdClaimantClaim.ocmc = false;

    it('should return correct url for ocmc claim', ()=> {
      //When
      const href = ocmcClaimantClaim.getHref();
      //Then
      expect(href).toEqual(ocmcBaseUrl + '/dashboard/1/claimant');
    });

    it('should return correct url for ccd claims', ()=> {
      //When
      const href = ccdClaimantClaim.getHref();
      //Then
      expect(href).toEqual( '/dashboard/1/claimant');
    });

    it('should translate claim to dashboard item when claim is not empty', () => {
      //Given
      const claim = new Claim();
      claim.draftClaimCreatedAt= new Date();
      claim.draftClaimCacheTtlDays = 30;
      //When
      const item = toDraftClaimDashboardItem(claim);
      //Then
      expect(item).not.toBeUndefined();
      expect(item.getDraftClaimDeletionDate()).toBeDefined();
    });

    it('should set claimant and defendant names on the draft dashboard item when the parties have names', () => {
      //Given
      const claim = new Claim();
      claim.draftClaimCreatedAt = new Date();
      claim.applicant1 = new Party();
      claim.applicant1.partyDetails = new PartyDetails({partyName: 'Claimant Ltd'});
      claim.respondent1 = new Party();
      claim.respondent1.partyDetails = new PartyDetails({partyName: 'Defendant Ltd'});
      //When
      const item = toDraftClaimDashboardItem(claim);
      //Then
      expect(item?.claimantName).toBe('Claimant Ltd');
      expect(item?.defendantName).toBe('Defendant Ltd');
    });

    it('should set empty claimant and defendant names on the draft dashboard item when the parties are missing', () => {
      //Given
      const claim = new Claim();
      claim.draftClaimCreatedAt = new Date();
      //When
      const item = toDraftClaimDashboardItem(claim);
      //Then
      expect(item?.claimantName).toBe('');
      expect(item?.defendantName).toBe('');
    });

    it('should not set a draft deletion date for legacy drafts without ttl marker', () => {
      //Given
      const claim = new Claim();
      claim.draftClaimCreatedAt= new Date();
      //When
      const item = toDraftClaimDashboardItem(claim);
      //Then
      expect(item.getDraftClaimDeletionDate()).toBeUndefined();
    });

    it('should not set a draft deletion date for drafts without the current ttl marker', () => {
      //Given
      const claim = new Claim();
      claim.draftClaimCreatedAt= new Date();
      claim.draftClaimCacheTtlDays = 180;
      //When
      const item = toDraftClaimDashboardItem(claim);
      //Then
      expect(item.getDraftClaimDeletionDate()).toBeUndefined();
    });

    it('should not show a Draft claim row after the claim has been submitted to CCD', () => {
      const claim = new Claim();
      claim.draftClaimCreatedAt = new Date();
      claim.id = '1790322528949860';
      claim.legacyCaseReference = '000JE005';

      expect(toDraftClaimDashboardItem(claim)).toBeUndefined();
    });

    it('should return undefined when claim is empty', async () => {
      //Given
      const claim = new Claim();
      //When
      const item = await toDraftClaimDashboardItem(claim);
      //Then
      expect(item).toBeUndefined();
    });

    it('should return undefined when claim is undefined', async () => {
      //When
      const item = await toDraftClaimDashboardItem(undefined);
      //Then
      expect(item).toBeUndefined();
    });

    it('should return empty status when there is no status', () => {
      //Given
      ccdClaimantClaim.status = 'CHANGE_BY_CLAIMANT';
      //When
      const status = ccdClaimantClaim.getStatus('en');
      //Then
      expect(status).toBe('');
    });

    it('should return matched status value when status exists', () => {
      //Given
      ccdClaimantClaim.status = 'NO_RESPONSE';
      //When
      const status = ccdClaimantClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_CLAIMANT.NO_RESPONSE_ON_TIME');
    });

    it('should return judgment requested status when default judgment has been requested', () => {
      //Given
      ccdClaimantClaim.status = 'DEFAULT_JUDGEMENT_REQUESTED';
      //When
      const status = ccdClaimantClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_CLAIMANT.COUNTY_COURT_JUDGMENT_REQUESTED');
    });

    it('should return judgment entered status when default judgment has been granted', () => {
      //Given
      ccdClaimantClaim.status = 'DEFAULT_JUDGEMENT_GRANTED';
      //When
      const status = ccdClaimantClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_CLAIMANT.COUNTY_COURT_JUDGMENT_ENTERED');
    });
  });

  describe('Dashboard defendant item', ()=>{
    const ocmcDefendantClaim = new DashboardDefendantItem();
    ocmcDefendantClaim.claimId = '1';
    ocmcDefendantClaim.ocmc = true;

    const ccdDefendantClaim = new DashboardDefendantItem();
    ccdDefendantClaim.claimId = '1';
    ccdDefendantClaim.ocmc = false;
    it('should return correct url for ocmc claim', ()=> {
      //When
      const href = ocmcDefendantClaim.getHref();
      //Then
      expect(href).toEqual(ocmcBaseUrl + '/dashboard/1/defendant');
    });

    it('should return correct url for ccd claims', ()=> {
      //When
      const href = ccdDefendantClaim.getHref();
      //Then
      expect(href).toEqual( '/dashboard/1/defendant');
    });

    it('should return translated status for claim', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.numberOfDays = '10';
      dashboardClaim.status ='NO_RESPONSE';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_DEFENDANT.NO_RESPONSE_ON_TIME');
    });

    it('should return translated status for default judgment requested', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.status = 'DEFAULT_JUDGEMENT_REQUESTED';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_DEFENDANT.COUNTY_COURT_JUDGMENT_REQUESTED');
    });

    it('should return legacy eligible for CCJ status', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.status = 'ELIGIBLE_FOR_CCJ';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_DEFENDANT.NO_RESPONSE_ELIGIBLE_CCJ');
    });

    it('should return judgment buffer eligible for CCJ status', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.status = 'JUDGMENT_BUFFER_ELIGIBLE';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_DEFENDANT.NO_RESPONSE_ELIGIBLE_CCJ_JUDGMENT_BUFFER');
    });

    it('should return claimant requested CCJ status when default judgment has been issued', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.status = 'DEFAULT_JUDGEMENT_ISSUED';
      dashboardClaim.defaultJudgementIssuedDate = '2023-02-24';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toContain('PAGES.DASHBOARD.STATUS_DEFENDANT.CLAIMANT_REQUESTED_CCJ');
    });

    it('should return the translated string without parameters when params is provided but empty', () => {
      // Given
      const translationKey = 'PAGES.DASHBOARD.STATUS_DEFENDANT.CLAIMANT_CONFIRMED_PAYMENT';
      const expectedTranslation = 'PAGES.DASHBOARD.STATUS_DEFENDANT.CLAIMANT_CONFIRMED_PAYMENT';
      const params: DashboardStatusTranslationParam[] = [];
      const lang = 'cy';

      // When
      const result = translate(translationKey, params, lang);

      // Then
      expect(result).toBe(expectedTranslation);
    });

    it('should return translated status for claim discontinued', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.status ='CASE_DISCONTINUED';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_DEFENDANT.CASE_DISCONTINUED');
    });

    it('should use empty status parameters when dates, amount and number of days are missing', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      //When
      const dashboardStatus = dashboardClaim.getDashboardStatus('en');
      //Then
      expect(dashboardStatus.NO_RESPONSE.parameter).toEqual([{key: 'numberOfDays', value: ''}]);
      expect(dashboardStatus.RESPONSE_OVERDUE.parameter).toEqual([{key: 'numberOfDays', value: ''}]);
      expect(dashboardStatus.ADMIT_PAY_BY_SET_DATE.parameter).toEqual([{key: 'paymentDate', value: ''}]);
      expect(dashboardStatus.MORE_TIME_REQUESTED.parameter).toEqual([{key: 'responseDeadline', value: ''}]);
      expect(dashboardStatus.REQUESTED_COUNTRY_COURT_JUDGEMENT.parameter?.[1]).toEqual({key: 'ccjRequestedDate', value: ''});
      expect(dashboardStatus.CLAIMANT_ACCEPTED_PARTIAL_ADMISSION.parameter?.[1]).toEqual({key: 'amount', value: ''});
    });

    it('should format status parameters when dates, amount and number of days are present', () => {
      //Given
      const dashboardClaim = new DashboardDefendantItem();
      dashboardClaim.numberOfDays = '10';
      dashboardClaim.numberOfDaysOverdue = '3';
      dashboardClaim.paymentDate = new Date(2026, 0, 5);
      dashboardClaim.responseDeadline = new Date(2026, 1, 6);
      dashboardClaim.ccjRequestedDate = new Date(2026, 2, 7);
      dashboardClaim.respondToAdmittedClaimOwingAmountPounds = 150;
      dashboardClaim.admittedAmount = 200;
      //When
      const dashboardStatus = dashboardClaim.getDashboardStatus('en');
      //Then
      expect(dashboardStatus.NO_RESPONSE.parameter).toEqual([{key: 'numberOfDays', value: '10'}]);
      expect(dashboardStatus.RESPONSE_OVERDUE.parameter).toEqual([{key: 'numberOfDays', value: '3'}]);
      expect(dashboardStatus.ADMIT_PAY_BY_SET_DATE.parameter).toEqual([{key: 'paymentDate', value: '5 January 2026'}]);
      expect(dashboardStatus.MORE_TIME_REQUESTED.parameter).toEqual([{key: 'responseDeadline', value: '6 February 2026'}]);
      expect(dashboardStatus.REQUESTED_COUNTRY_COURT_JUDGEMENT.parameter?.[1]).toEqual({key: 'ccjRequestedDate', value: '7 March 2026'});
      expect(dashboardStatus.CLAIMANT_ACCEPTED_PARTIAL_ADMISSION.parameter?.[1]).toEqual({key: 'amount', value: '£150'});
    });
  });

  describe('Dashboard claimant item', ()=>{
    const ocmcDefendantClaim = new DashboardClaimantItem();
    ocmcDefendantClaim.claimId = '1';
    ocmcDefendantClaim.ocmc = true;

    const ccdDefendantClaim = new DashboardClaimantItem();
    ccdDefendantClaim.claimId = '1';
    ccdDefendantClaim.ocmc = false;

    it('should return correct url for ocmc claim', ()=> {
      //When
      const href = ocmcDefendantClaim.getHref();
      //Then
      expect(href).toEqual(ocmcBaseUrl + '/dashboard/1/claimant');
    });

    it('should return correct url for ccd claims', ()=> {
      //When
      const href = ccdDefendantClaim.getHref();
      //Then
      expect(href).toEqual( '/dashboard/1/claimant');
    });

    it('should return translated status for claim', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='NO_RESPONSE';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.NO_RESPONSE_ON_TIME');
    });

    it('should return wait-for-response status when RESPONSE_OVERDUE during breathing space', () => {
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'RESPONSE_OVERDUE';

      const status = dashboardClaim.getStatus('en');

      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.NO_RESPONSE_ON_TIME');
    });

    it('should return translated status for claim CLAIM_SUBMIT_HWF', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='CLAIM_SUBMIT_HWF';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.CLAIM_SUBMIT_HWF');
    });

    it('should return translated status for claim CLAIMANT_REJECTED_PAYMENT_PLAN', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='CLAIMANT_REJECTED_PAYMENT_PLAN';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.CLAIMANT_REJECTED_PAYMENT_PLAN');
    });

    it('should return translated status for claim - Claimant rejected the repayment plan and requested judge decision', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='CLAIMANT_REJECTED_PAYMENT_PLAN_REQ_JUDGE_DECISION';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.REJECTED_PAYMENT_PLAN_REQUEST_JUDGE_DECISION');
    });

    it('should return translated status for claim HWF_MORE_INFORMATION_NEEDED', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='HWF_MORE_INFORMATION_NEEDED';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_MORE_INFORMATION_NEEDED');
    });

    it('should return translated status for claim CLAIMANT_HWF_NO_REMISSION', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'CLAIMANT_HWF_NO_REMISSION';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_NO_REMISSION');
    });

    it('should return translated status for claim CLAIMANT_HWF_PARTIAL_REMISSION', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'CLAIMANT_HWF_PARTIAL_REMISSION';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_PARTIAL_REMISSION');
    });

    it('should return translated status for claim CLAIMANT_HWF_UPDATED_REF_NUMBER', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'CLAIMANT_HWF_UPDATED_REF_NUMBER';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_UPDATED_REF_NUMBER');
    });

    it('should return translated status for claim CLAIMANT_HWF_INVALID_REF_NUMBER', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'CLAIMANT_HWF_INVALID_REF_NUMBER';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_INVALID_REF_NUMBER');

    });

    it('should return translated status for claim CLAIMANT_HWF_FEE_PAYMENT_OUTCOME', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'CLAIMANT_HWF_FEE_PAYMENT_OUTCOME';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.HWF_FEE_PAYMENT_OUTCOME');
    });

    it('should return the translated string without parameters when params is provided but empty', () => {
      // Given
      const translationKey = 'PAGES.DASHBOARD.STATUS.CLAIMANT_CONFIRMED_PAYMENT';
      const expectedTranslation = 'PAGES.DASHBOARD.STATUS.CLAIMANT_CONFIRMED_PAYMENT';
      const params: DashboardStatusTranslationParam[] = [];
      const lang = 'cy';

      // When
      const result = translate(translationKey, params, lang);

      // Then
      expect(result).toBe(expectedTranslation);
    });

    it('should return translated status for claim WAITING_FOR_CLAIMANT_INTENT_DOC_UPLOAD_PRE_DEF_NOC_ONLINE', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='WAITING_FOR_CLAIMANT_INTENT_DOC_UPLOAD_PRE_DEF_NOC_ONLINE';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.WAITING_CLAIMANT_INTENT_DOC_UPLOAD_PRE_DEF_NOC_ONLINE');
    });

    it('should return translated status for claim WAITING_FOR_CLAIMANT_INTENT_DOC_UPLOAD_POST_DEF_NOC_ONLINE', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status ='WAITING_FOR_CLAIMANT_INTENT_DOC_UPLOAD_POST_DEF_NOC_ONLINE';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.WAITING_CLAIMANT_INTENT_DOC_UPLOAD_POST_DEF_NOC_ONLINE');
    });

    it('should return translated status for claim SDO_ORDER_LEGAL_ADVISER_CREATED', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'SDO_ORDER_LEGAL_ADVISER_CREATED';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.SDO_ORDER_LEGAL_ADVISER_STATUS');

    });

    it('should return translated status for claim SDO_ORDER_LEGAL_ADVISER_CREATED', () => {
      //Given
      const dashboardClaim = new DashboardClaimantItem();
      dashboardClaim.status = 'DEFENDANT_APPLY_NOC';
      //When
      const status = dashboardClaim.getStatus('en');
      //Then
      expect(status).toBe('PAGES.DASHBOARD.STATUS_CLAIMANT.RESPONSE_BY_POST');
    });
  });
});
