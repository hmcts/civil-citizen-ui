import type {Claim} from 'common/models/claim';
import Axios, {AxiosInstance} from 'axios';
import type {AppRequest} from 'common/models/AppRequest';
import type {CivilClaimResponse, ClaimFeeData} from 'common/models/civilClaimResponse';
import type {FeeRanges} from 'common/models/feeRange';
import type {CaseDocument} from 'common/models/document/caseDocument';
import type {ClaimUpdate} from 'models/events/eventDto';
import {CaseEvent} from 'models/events/caseEvent';
import type {CourtLocation} from 'models/courts/courtLocations';
import type {FileStreamResponse} from 'common/models/FileStreamResponse';
import type {FileUpload} from 'models/caseProgression/fileUpload';
import type {
  DashboardClaimantResponse,
  DashboardDefendantResponse,
} from 'common/models/dashboard/dashboarddefendantresponse';
import type {RepaymentDecisionType} from 'models/claimantResponse/RepaymentDecisionType';
import type {CCDClaimantProposedPlan} from 'models/claimantResponse/ClaimantProposedPlan';
import type {PaymentInformation} from 'models/feePayment/paymentInformation';
import type {HearingFee} from 'models/caseProgression/hearingFee/hearingFee';
import type {ClaimantResponseRequestJudgementByAdmissionOrDeterminationToCCD} from 'services/translation/claimantResponse/ccdRequestJudgementTranslation';
import type {DashboardNotificationList} from 'models/dashboard/dashboardNotificationList';
import type {Dashboard} from 'models/dashboard/dashboard';
import type {DashboardNotification} from 'models/dashboard/dashboardNotification';
import type {GAFeeRequestBody} from 'services/features/generalApplication/feeDetailsService';
import type {CCDGeneralApplication} from 'models/gaEvents/eventDto';
import {buildAuthenticatedConfig} from 'client/common/civilServiceRequest';
import type {RouteParam} from 'common/utils/routeParamUtils';
import * as calculations from './civilService/calculations';
import * as caseAccess from './civilService/caseAccess';
import * as claims from './civilService/claims';
import * as dashboard from './civilService/dashboard';
import * as documents from './civilService/documents';
import * as events from './civilService/events';
import * as feesAndPayments from './civilService/feesAndPayments';
import * as referenceData from './civilService/referenceData';

export class CivilServiceClient {
  client: AxiosInstance;

  constructor(baseURL: string, isDocumentInstance?: boolean) {
    if (isDocumentInstance) {
      this.client = Axios.create({
        baseURL,
        responseType: 'arraybuffer',
        responseEncoding: 'binary',
      });
    } else {
      this.client = Axios.create({
        baseURL,
      });
    }
  }

  getConfig(req: AppRequest) {
    return buildAuthenticatedConfig(req);
  }

  async getClaimsForClaimant(req: AppRequest): Promise<DashboardClaimantResponse> {
    return claims.getClaimsForClaimant(this, req);
  }

  async getClaimsForDefendant(req: AppRequest): Promise<DashboardDefendantResponse> {
    return claims.getClaimsForDefendant(this, req);
  }

  async retrieveByDefendantId(req: AppRequest): Promise<CivilClaimResponse[]> {
    return claims.retrieveByDefendantId(this, req);
  }

  async retrieveClaimDetails(claimId: RouteParam, req: AppRequest): Promise<Claim> {
    return claims.retrieveClaimDetails(this, claimId, req);
  }

  async verifyPin(req: AppRequest, pin: string, caseReference: string): Promise<Claim> {
    return caseAccess.verifyPin(this, req, pin, caseReference);
  }

  async verifyOcmcPin(pin: string, caseReference: string): Promise<string> {
    return caseAccess.verifyOcmcPin(this, pin, caseReference);
  }

  async isDefendantLinked(caseReference: string): Promise<boolean> {
    return caseAccess.isDefendantLinked(this, caseReference);
  }

  async assignDefendantToClaim(claimId: RouteParam, req: AppRequest, pin: string): Promise<void> {
    return caseAccess.assignDefendantToClaim(this, claimId, req, pin);
  }

  async getUserCaseRoles(claimId: RouteParam, req: AppRequest) {
    return caseAccess.getUserCaseRoles(this, claimId, req);
  }

  async getAirlines(req: AppRequest): Promise<any> {
    return referenceData.getAirlines(this, req);
  }

  async getCourtLocations(req: AppRequest): Promise<CourtLocation[]> {
    return referenceData.getCourtLocations(this, req);
  }

  async getFeeRanges(req: AppRequest): Promise<FeeRanges> {
    return feesAndPayments.getFeeRanges(this, req);
  }

  async getHearingAmount(amount: number, req: AppRequest): Promise<HearingFee> {
    return feesAndPayments.getHearingAmount(this, amount, req);
  }

  async getClaimAmountFee(amount: number, req: AppRequest): Promise<number> {
    return feesAndPayments.getClaimAmountFee(this, amount, req);
  }

  async getClaimFeeData(amount: number, req: AppRequest): Promise<ClaimFeeData> {
    return feesAndPayments.getClaimFeeData(this, amount, req);
  }

  async getGeneralApplicationFee(feeRequestBody: GAFeeRequestBody, req: AppRequest): Promise<ClaimFeeData> {
    return feesAndPayments.getGeneralApplicationFee(this, feeRequestBody, req);
  }

  async getFeePaymentRedirectInformation(
    claimId: RouteParam,
    feeType: string,
    req: AppRequest,
  ): Promise<PaymentInformation> {
    return feesAndPayments.getFeePaymentRedirectInformation(this, claimId, feeType, req);
  }

  async getFeePaymentStatus(
    claimId: RouteParam,
    paymentReference: string,
    feeType: string,
    req: AppRequest,
  ): Promise<PaymentInformation> {
    return feesAndPayments.getFeePaymentStatus(this, claimId, paymentReference, feeType, req);
  }

  async calculateClaimInterest(claim: ClaimUpdate, req?: AppRequest): Promise<number> {
    return calculations.calculateClaimInterest(claim, () => this.calculateClaimInterestFromCivilService(claim), req);
  }

  // Keep the downstream call separate from request-scoped interest caching.
  private async calculateClaimInterestFromCivilService(claim: ClaimUpdate): Promise<number> {
    return calculations.calculateClaimInterestFromCivilService(this, claim);
  }

  async calculateClaimTotalAmount(claim: ClaimUpdate): Promise<number> {
    return calculations.calculateClaimTotalAmount(this, claim);
  }

  async calculateExtendedResponseDeadline(extendedDeadline: Date, plusDays: number, req: AppRequest): Promise<Date> {
    return calculations.calculateExtendedResponseDeadline(this, extendedDeadline, plusDays, req);
  }

  async getAgreedDeadlineResponseDate(claimId: RouteParam, req: AppRequest): Promise<Date> {
    return calculations.getAgreedDeadlineResponseDate(this, claimId, req);
  }

  async getCalculatedDecisionOnClaimantProposedRepaymentPlan(
    claimId: RouteParam,
    req: AppRequest,
    claimantProposedPlan: CCDClaimantProposedPlan,
  ): Promise<RepaymentDecisionType> {
    return calculations.getCalculatedDecisionOnClaimantProposedRepaymentPlan(this, claimId, req, claimantProposedPlan);
  }

  async uploadDocument(req: AppRequest, file: FileUpload): Promise<CaseDocument> {
    return documents.uploadDocument(this, req, file);
  }

  async deleteDocument(req: AppRequest, documentId: string): Promise<void> {
    return documents.deleteDocument(this, req, documentId);
  }

  async retrieveDocument(req: AppRequest, documentId: string) {
    return documents.retrieveDocument(this, req, documentId);
  }

  async retrieveDocumentStream(req: AppRequest, documentId: string): Promise<FileStreamResponse> {
    return documents.retrieveDocumentStream(this, req, documentId);
  }

  filterDashboardNotificationItems(dashboardNotifications: DashboardNotification[], req: AppRequest): DashboardNotification[] {
    return dashboard.filterDashboardNotificationItems(dashboardNotifications, req);
  }

  async retrieveNotification(claimId: RouteParam, role: string, req: AppRequest): Promise<DashboardNotificationList> {
    return dashboard.retrieveNotification(this, claimId, role, req);
  }

  async retrieveGaNotification(
    appIds: string[],
    role: string,
    req: AppRequest,
  ): Promise<Map<string, DashboardNotificationList>> {
    return dashboard.retrieveGaNotification(this, appIds, role, req);
  }

  async retrieveDashboard(claimId: RouteParam, role: string, req: AppRequest): Promise<Dashboard> {
    return dashboard.retrieveDashboard(this, claimId, role, req);
  }

  async createDashboard(req: AppRequest): Promise<void> {
    return dashboard.createDashboard(this, req);
  }

  async recordClick(id: string, req: AppRequest): Promise<void> {
    return dashboard.recordClick(this, id, req);
  }

  async updateTaskStatus(taskId: string, req: AppRequest): Promise<void> {
    return dashboard.updateTaskStatus(this, taskId, req);
  }

  async submitDefendantResponseEvent(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.DEFENDANT_RESPONSE_CUI, claimId, updatedClaim, req);
  }

  async submitClaimantResponseEvent(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.CLAIMANT_RESPONSE_CUI, claimId, updatedClaim, req);
  }

  async submitAgreedResponseExtensionDateEvent(
    claimId: RouteParam,
    updatedClaim: ClaimUpdate,
    req: AppRequest,
  ): Promise<Claim> {
    return this.submitEvent(CaseEvent.INFORM_AGREED_EXTENSION_DATE_SPEC, claimId, updatedClaim, req);
  }

  async submitDraftClaim(updatedClaim: ClaimUpdate, req: AppRequest, submissionId?: string): Promise<Claim> {
    return this.submitEvent(CaseEvent.CREATE_LIP_CLAIM, 'draft', updatedClaim, req, submissionId);
  }

  async submitClaimAfterPayment(claimId: RouteParam, claim: Claim, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.CREATE_CLAIM_SPEC_AFTER_PAYMENT, claimId,
      {
        issueDate: claim.issueDate,
        respondent1ResponseDeadline: claim.respondent1ResponseDeadline,
      }, req);
  }

  async submitClaimantResponseDJEvent(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.DEFAULT_JUDGEMENT_SPEC, claimId, updatedClaim, req);
  }

  async submitTrialArrangement(claimId: RouteParam, updatedClaim: ClaimUpdate, req?: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.TRIAL_ARRANGEMENTS, claimId, updatedClaim, req);
  }

  async submitClaimantResponseForRequestJudgementAdmission(
    claimId: RouteParam,
    updatedClaim: ClaimantResponseRequestJudgementByAdmissionOrDeterminationToCCD,
    req: AppRequest,
  ): Promise<Claim> {
    return this.submitEvent(CaseEvent.REQUEST_JUDGEMENT_ADMISSION_SPEC, claimId, updatedClaim, req);
  }

  async submitClaimSettled(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.LIP_CLAIM_SETTLED, claimId, updatedClaim, req);
  }

  async submitCancelUnissuedClaim(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.CANCEL_UNISSUED_CLAIM, claimId, updatedClaim, req);
  }

  async submitDefendantSignSettlementAgreementEvent(
    claimId: RouteParam,
    updatedClaim: ClaimUpdate,
    req: AppRequest,
  ): Promise<Claim> {
    return this.submitEvent(CaseEvent.DEFENDANT_SIGN_SETTLEMENT_AGREEMENT, claimId, updatedClaim, req);
  }

  async submitCreateServiceRequestEvent(claimId: RouteParam, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.CREATE_SERVICE_REQUEST_CUI, claimId, {}, req);
  }

  async submitJudgmentPaidInFull(claimId: RouteParam, updatedClaim: ClaimUpdate, req?: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.JUDGMENT_PAID_IN_FULL, claimId, updatedClaim, req);
  }

  async submitInitiateGeneralApplicationEvent(
    claimId: RouteParam,
    updatedApplication: CCDGeneralApplication,
    req?: AppRequest,
  ): Promise<Claim> {
    return this.submitEvent(CaseEvent.INITIATE_GENERAL_APPLICATION, claimId, updatedApplication, req);
  }

  async submitInitiateGeneralApplicationEventForCosc(
    claimId: RouteParam,
    updatedApplication: CCDGeneralApplication,
    req?: AppRequest,
  ): Promise<Claim> {
    return this.submitEvent(CaseEvent.INITIATE_GENERAL_APPLICATION_COSC, claimId, updatedApplication, req);
  }

  async submitRequestForReconsideration(claimId: RouteParam, updatedClaim: ClaimUpdate, req?: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.REQUEST_FOR_RECONSIDERATION, claimId, updatedClaim, req);
  }

  async submitEnterBreathingSpace(claimId: RouteParam, updatedClaim: ClaimUpdate, req?: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.ENTER_BREATHING_SPACE_SPEC, claimId, updatedClaim, req);
  }

  async submitLiftBreathingSpace(claimId: RouteParam, updatedClaim: ClaimUpdate, req?: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.LIFT_BREATHING_SPACE_SPEC, claimId, updatedClaim, req);
  }

  async submitQueryManagementRaiseQuery(claimId: RouteParam, updatedClaim: ClaimUpdate, req: AppRequest): Promise<Claim> {
    return this.submitEvent(CaseEvent.QUERY_MANAGEMENT_RAISE_QUERY, claimId, updatedClaim, req);
  }

  async submitEvent(
    event: CaseEvent,
    claimId: RouteParam,
    updatedClaim?: ClaimUpdate,
    req?: AppRequest,
    submissionId?: string,
  ): Promise<Claim> {
    return events.submitEvent(this, event, claimId, updatedClaim, req, submissionId);
  }
}
