const config = require('../../../config');
const deepEqualInAnyOrder = require('deep-equal-in-any-order');
const breathingSpace = require('../fixtures/events/breathingSpace.js');
const extendResponseDeadline = require('../fixtures/events/extendResponseDeadline.js');
const dismissCase = require('../fixtures/events/dismissCase.js');
const mediation = require('../fixtures/events/mediation.js');
const admitAllClaimantResponse = require('../fixtures/events/admitAllClaimantResponse.js');
const partAdmitClaimantResponse = require('../fixtures/events/partAdmitClaimantResponse.js');
const rejectAllClaimantResponse = require('../fixtures/events/rejectAllClaimantResponse.js');
const rejectAllClaimantResponseCarm = require('../fixtures/events/rejectAllClaimantResponseCarm.js');
const createSDOReqPayload = require('../fixtures/events/createSDO.js');
const createAnAssistedOrder = require('../fixtures/events/createAnAssistedOrder');
const createRequestForReconsideration = require('../fixtures/events/createRequestForReconsideration');
const createATrialArrangement = require('../fixtures/events/createATrialArrangement');
const discontinueClaimSpec = require('../fixtures/events/discontinueClaimSpec');
const settleClaim1v1Spec = require('../fixtures/events/settleClaim1v1Spec');
const evidenceUpload = require('../fixtures/events/evidenceUpload');
const testingSupport = require('./testingSupport');
const lodash = require('lodash');
const { dateTime } = require('../../specClaimHelpers/api/dataHelper');

let chai, expect, assert;

(async () => {
  chai = await import('chai');

  chai.use(deepEqualInAnyOrder);
  chai.config.truncateThreshold = 0;

  expect = chai.expect;
  assert = chai.assert;

})().catch(error => {
  console.error('Failed to load chai:', error);
});

const {
  waitForFinishedBusinessProcess, waitForGAFinishedBusinessProcess, hearingFeeUnpaid, bundleGeneration, uploadDocument, triggerTrialArrangements,
  assertEmailSent, assertNoEmailSent, assertEmailSentByReference,
} = require('./testingSupport');
const {assignCaseRoleToUser, addUserCaseMapping, unAssignAllUsers} = require('./caseRoleAssignmentHelper');
const apiRequest = require('./apiRequest.js');
const claimSpecData = require('../fixtures/events/createClaimSpec.js');
const smallClaimSpecData = require('../fixtures/events/createSmallTrackClaimSpec');
const claimSpecDataFastTrack = require('../fixtures/events/createClaimSpecFastTrack');
const claimSpecDataLRvLR = require('../fixtures/events/createClaimSpecLRvLR.js');
const claimSpecDataFastTrackLRvLR = require('../fixtures/events/createClaimSpecFastTrackLrvLR');
const defendantResponse = require('../fixtures/events/createDefendantResponse.js');
const claimantResponse = require('../fixtures/events/createClaimantResponseToDefence.js');
const caseProgressionToSDOState = require('../fixtures/events/createCaseProgressionToSDOState');
const translatedDocUpload = require('../fixtures/events/translatedDocUpload');
const caseProceedsInCaseman = require('../fixtures/events/caseProceedsInCaseman');
const settleClaim = require('../fixtures/events/settleClaim');
const stayCase = require('../fixtures/events/stayCase');
const manageStay = require('../fixtures/events/manageStay');
const caseProgressionToHearingInitiated = require('../fixtures/events/createCaseProgressionToHearingInitiated');
const hwfPayloads = require('../fixtures/events/hwfPayloads.js');
const {fetchCaseDetails} = require('./apiRequest');
const idamHelper = require('./idamHelper');
const mediationDocumentsCui = require('../fixtures/events/mediation/uploadMediationDocuments');
const mediationDocumentsLr = require('../fixtures/events/mediation/uploadMediationDocumentsLR');
const createLipClaim = require('../fixtures/events/createLiPClaim.js');
const createLiPClaimForCompany = require('../fixtures/events/createLiPClaimForCompany.js');
const createLipClaimDefendantCompany = require('../fixtures/events/createLiPClaimDefendantCompany');
const createLipClaimDefendantSoleTrader = require('../fixtures/events/createLiPClaimDefendantSoleTrader.js');
const createLipClaimSoleTraderVCompany = require('../fixtures/events/createLiPClaimSoleTraderVCompany.js');
const createLipClaimIndVOrg = require('../fixtures/events/createLiPClaimIndVOrg.js');
const makeAnOrderGA = require('../fixtures/events/makeAnOrderGA.js');
const uploadTranslatedDoc = require('../fixtures/events/uploadTranslatedDoc');

const data = {
  CREATE_SPEC_CLAIM: (mpScenario) => claimSpecData.createClaim(mpScenario),
  CREATE_SPEC_CLAIM_SMALLTRACK: (defType) => smallClaimSpecData.createClaim(defType),
  CREATE_SPEC_CLAIMLRvLR: (mpScenario) => claimSpecDataLRvLR.createClaim(mpScenario),
  CREATE_SPEC_CLAIM_FASTTRACK: (mpScenario) => claimSpecDataFastTrack.createClaim(mpScenario),
  CREATE_SPEC_CLAIM_FASTTRACKLRvLR: (mpScenario) => claimSpecDataFastTrackLRvLR.createClaim(mpScenario),
  CREATE_LIP_CLAIM: (user, userId, totalClaimAmount, language) => createLipClaim(user, userId, totalClaimAmount, language),
  CREATE_LIP_CLAIM_FOR_COMPANY: (user, userId, totalClaimAmount) => createLiPClaimForCompany(user, userId, totalClaimAmount),
  CREATE_LIP_CLAIM_DEFENDANT_COMPANY: (user, userId, totalClaimAmount) => createLipClaimDefendantCompany(user, userId, totalClaimAmount),
  CREATE_LIP_CLAIM_DEFENDANT_SOLE_TRADER: (user, userId, totalClaimAmount) => createLipClaimDefendantSoleTrader(user, userId, totalClaimAmount),
  CREATE_LIP_CLAIM_SOLE_TRADER_V_COMPANY: (user, userId, totalClaimAmount) => createLipClaimSoleTraderVCompany(user, userId, totalClaimAmount),
  CREATE_LIP_CLAIM_IND_V_ORGANISATION: (user, userId, totalClaimAmount) => createLipClaimIndVOrg(user, userId, totalClaimAmount),
  DEFENDANT_RESPONSE: (response, camundaEvent) => require('../fixtures/events/defendantLRResponse').respondToClaim(response, camundaEvent),
  DEFAULT_JUDGEMENT_SPEC: require('../fixtures/defaultJudgmentSpec'),
  DISCONTINUE_CLAIM: (mpScenario) => discontinueClaimSpec.discontinueClaim(mpScenario),
  SETTLE_CLAIM_MARK_PAID_FULL: () => settleClaim1v1Spec.settleClaim(),
};

let caseId, eventName, payload;
let caseData = {};

// The opt-in run has one case per process. Keep its ID in the private
// report directory for correlating the mock journal, never in the summary.
function recordComparisonCase(id, details = {}) {
  if (process.env.PROGRESSION_CASE_FILE) {
    const fs = require('node:fs');
    const file = process.env.PROGRESSION_CASE_FILE;
    const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    if (previous.id && previous.id !== String(id)) throw new Error('Comparison changed case');
    fs.writeFileSync(file, JSON.stringify({...previous, id: String(id), ...details}), {mode: 0o600});
  }
}

// The actor scheduling a hearing may see its due date without the internal payment fields.
async function comparisonPaymentData(id) {
  const details = await apiRequest.fetchCaseDetailsAsSystemUser(id);
  if (String(details.id) !== String(id) || !details.case_data?.legacyCaseReference) {
    throw new Error('Missing or mismatched comparison case');
  }
  return details.case_data;
}

module.exports = {

  makeOrderGA: async (gaCaseId, courtResponseType, user = config.judgeUserWithRegionId2) => {
    console.log('Make an Order of GA: ' + gaCaseId);
    eventName = 'MAKE_DECISION';
    const document = await uploadDocument();
    switch(courtResponseType){
      case 'approveOrEdit':
        payload = makeAnOrderGA.makeAnOrderGA(document);
        break;
      case 'dismissAnOrder':
        payload = makeAnOrderGA.dismissAnOrderGA(document);
        break;
      case 'giveDirections':
        payload = makeAnOrderGA.giveDirections(document);
        break;
      case 'freeFormOrder':
        payload = makeAnOrderGA.freeFormOrder(document);
        break;
      case 'withoutNoticeToWith':
        payload = makeAnOrderGA.withoutNoticeToWith(document);
        break;
      case 'writtenRepresentations':
        payload = makeAnOrderGA.writtenRepresentations(document);
        break;
      case 'requestMoreInformation':
        payload = makeAnOrderGA.requestMoreInformation(document);
        break;
      case 'listForHearing':
        payload = makeAnOrderGA.listForHearing(document);
        break;
      default:
        payload = makeAnOrderGA.makeAnOrderGA(document);
        break;
    }
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForGAFinishedBusinessProcess(gaCaseId, user);
    await waitForTimeout(1000);
    await assertSubmittedGASpecEvent(gaCaseId, 'APPLICATION_SUBMITTED_AWAITING_JUDICIAL_DECISION', user);
  },

  performBundleGeneration: async (user, caseId) => {
    console.log('This is inside performBundleGeneration() : ' + caseId);
    await bundleGeneration(caseId);
    console.log('End of performBundleGeneration()');
  },

  performCaseHearingFeeUnpaid: async (user, caseId) => {
    console.log('This is inside performCaseHearingFeeUnpaid() : ' + caseId);
    await hearingFeeUnpaid(caseId);
    console.log('End of performCaseHearingFeeUnpaid()');
  },

  triggerTrialArrangementsNotifications: async (user, caseId) => {
    console.log('This is inside triggerTrialArrangements() : ' + caseId);
    await triggerTrialArrangements(caseId);
    console.log('End of triggerTrialArrangements()');
  },

  assertEmailSent: async (caseId, options) => {
    console.log('This is inside assertEmailSent() : ' + caseId);
    const entry = await assertEmailSent(caseId, options);
    console.log('End of assertEmailSent()');
    return entry;
  },

  assertEmailSentByReference: async (caseId, options) => {
    console.log('This is inside assertEmailSentByReference() : ' + caseId);
    const entry = await assertEmailSentByReference(caseId, options);
    console.log('End of assertEmailSentByReference()');
    return entry;
  },

  assertNoEmailSent: async (caseId, options) => {
    console.log('This is inside assertNoEmailSent() : ' + caseId);
    await assertNoEmailSent(caseId, options);
    console.log('End of assertNoEmailSent()');
  },

  waitForFinishedBusinessProcess: async () => {
    await waitForFinishedBusinessProcess(caseId);
  },

  waitForFinishedBusinessProcessForCase: async (targetCaseId, user) => {
    await waitForFinishedBusinessProcess(targetCaseId, user);
  },

  setCaseId: async (id) => {
    caseId = id;
    recordComparisonCase(id);
  },

  performEvidenceUpload: async (user, caseId, claimType) => {
    console.log('This is inside performEvidenceUpload() : ' + caseId);
    eventName = 'EVIDENCE_UPLOAD_APPLICANT';
    const document = await uploadDocument();
    recordComparisonCase(caseId, {evidenceId: document.document_url?.split('/').pop()});
    let payload;
    if (claimType === 'FastTrack') {
      payload = evidenceUpload.evidenceUploadFastTrack(document);
    } else if (claimType === 'SmallClaims') {
      payload = evidenceUpload.evidenceUploadSmallClaims(document);
    }
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    if (claimType === 'FastTrack') {
      await assertSubmittedSpecEvent(config.claimState.HEARING_READINESS);
    } else {
      await assertSubmittedSpecEvent(config.claimState.CASE_PROGRESSION);
    }
    console.log('End of performEvidenceUpload()');
  },

  performEvidenceUploadCitizen: async (user, caseId, claimType) => {
    console.log('This is inside performEvidenceUploadCitizen() : ' + caseId);
    eventName = 'EVIDENCE_UPLOAD_RESPONDENT';
    const document = await uploadDocument();
    recordComparisonCase(caseId, {evidenceId: document.document_url?.split('/').pop()});
    let payload;
    if (claimType === 'FastTrack') {
      payload = evidenceUpload.evidenceUploadFastClaimsLipRespondent(document);
    } else if (claimType === 'SmallClaims') {
      payload = evidenceUpload.evidenceUploadSmallClaimsLipRespondent(document);
    }
    await apiRequest.setupTokens(user);
    await apiRequest.startEventForCitizen(eventName, caseId, payload);
    await waitForFinishedBusinessProcess(caseId);
    console.log('End of performEvidenceUploadCitizen()');
  },

  performTrialArrangements: async (user, caseId) => {
    console.log('This is inside performTrialArrangements() : ' + caseId);
    eventName = 'TRIAL_READINESS';
    const payload = createATrialArrangement.createATrialArrangement();
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.HEARING_READINESS);
    console.log('End of performTrialArrangements()');
  },

  performTrialArrangementsCitizen: async (user, caseId) => {
    console.log('This is inside performTrialArrangementsCitizen() : ' + caseId);
    eventName = 'TRIAL_READINESS';
    const payload = createATrialArrangement.createATrialArrangementRespondentLip();
    await apiRequest.setupTokens(user);
    await apiRequest.startEventForCitizen(eventName, caseId, payload);
    await waitForFinishedBusinessProcess(caseId);
    console.log('End of performTrialArrangementsCitizen()');
  },

  performRequestForReconsideration: async (user, caseId) => {
    console.log('This is inside performRequestForReconsideration() : ' + caseId);
    eventName = 'REQUEST_FOR_RECONSIDERATION';
    const payload = createRequestForReconsideration.createATrialArrangement();
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.CASE_PROGRESSION);
    console.log('End of performRequestForReconsideration()');
  },

  performAnAssistedOrder: async (user, caseId) => {
    console.log('This is inside performAnAssistedOrder() : ' + caseId);
    eventName = 'GENERATE_DIRECTIONS_ORDER';
    const document = await uploadDocument();
    const payload = createAnAssistedOrder.createAnAssistedOrder(document);
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.CASE_PROGRESSION);
    console.log('End of performAnAssistedOrder()');
  },

  performCaseProgressedToHearingInitiated: async (user, caseId, hearingDate = '2023-11-10') => {
    console.log('This is inside performCaseProgressedToHearingInitiated() : ' + caseId);
    eventName = 'HEARING_SCHEDULED';
    const payload = caseProgressionToHearingInitiated.createCaseProgressionToHearingInitiated(hearingDate);
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.HEARING_READINESS);
    if (process.env.PROGRESSION_CASE_FILE) {
      const data = await comparisonPaymentData(caseId);
      const hearing = data.hearingFeePBADetails;
      const reference = hearing?.serviceReqReference || hearing?.serviceRequestReference;
      if (!data.hearingDueDate || !reference) throw new Error('Missing hearing service after scheduling');
      recordComparisonCase(caseId, {hearing: reference, legacy: data.legacyCaseReference});
    }
    console.log('End of performCaseProgressedToHearingInitiated()');
  },

  performCaseProgressedToSDO: async (user, caseId, claimType) => {
    console.log('This is inside performCaseProgressedToSDO : ' + caseId);
    eventName = 'CREATE_SDO';
    const document = await uploadDocument();
    let payload;
    if (claimType === 'SmallClaimsThousand') {
      payload = caseProgressionToSDOState.SDOpayloadForLA();
    } else{
      payload = caseProgressionToSDOState.createCaseProgressionToSDOState(claimType, document);
    }
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.CASE_PROGRESSION);
    console.log('End of performCaseProgressedToSDO()');
  },

  performTranslatedDocUpload: async (user, caseId) => {
    console.log('This is inside performTranslatedDocUpload : ' + caseId);
    eventName = 'UPLOAD_TRANSLATED_DOCUMENT';
    const document = await uploadDocument();
    const payload = translatedDocUpload.uploadDoc(document);
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.PENDING_CASE_ISSUED);
    console.log('End of performTranslatedDocUpload()');
  },

  performCitizenResponse: async (user, caseId, claimType = 'SmallClaims', responseType, partyType, language = 'ENGLISH', respondentLanguage = 'ENGLISH', expectedStatus = 200) => {
    console.log('This is inside performCitizenResponse : ' + caseId);
    let totalClaimAmount, eventName = 'DEFENDANT_RESPONSE_CUI';
    let payload = {};
    if (claimType === 'FastTrack') {
      console.log('FastTrack claim...');
      totalClaimAmount = '15000';
    } else if (claimType === 'Intermediate') {
      totalClaimAmount = '26000';
    } else if (claimType === 'Multi') {
      totalClaimAmount = '150000';
    } else if (claimType === 'SmallClaimsThousand') {
      console.log('SmallClaim of 1000 pounds...');
      totalClaimAmount = '1000';
    } else {
      console.log('SmallClaim...');
      totalClaimAmount = '1500';
    }
    payload = defendantResponse.createDefendantResponse(totalClaimAmount, responseType, claimType, partyType, language, respondentLanguage);
    //console.log('The payload : ' + payload);
    await apiRequest.setupTokens(user);
    await apiRequest.startEventForCitizen(eventName, caseId, payload, expectedStatus);
    if (expectedStatus === 200) {
      await waitForFinishedBusinessProcess(caseId);
    }
    console.log('End of performCitizenResponse()');
  },

  performLrResponse: async (user, caseId, claimType = 'SmallClaims', responseType, partyType) => {
    console.log('This is inside performLrResponse : ' + caseId);
    await apiRequest.setupTokens(user);
    eventName = 'DEFENDANT_RESPONSE_SPEC';
    let totalClaimAmount;

    if (claimType === 'FastTrack') {
      console.log('FastTrack claim...');
      totalClaimAmount = '15000';
    } else {
      console.log('SmallClaim...');
      totalClaimAmount = '1500';
    }

    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);

    let defendantResponseData = defendantResponse.createDefendantResponse(totalClaimAmount, responseType, claimType, partyType);

    caseData = returnedCaseData;

    console.log(`${claimType} ${partyType}`);

    for (let pageId of Object.keys(defendantResponseData.userInput)) {
      await assertValidDataSpec(defendantResponseData, pageId);
    }

    await assertSubmittedSpecEvent();
    await waitForFinishedBusinessProcess(caseId);

    deleteCaseFields('respondent1Copy');
    console.log('End of performLrResponse()');
  },

  amendRespondent1ResponseDeadline: async (user, date = '2025-11-19T15:59:50') => {
    await apiRequest.setupTokens(user);
    let respondent1deadline ={};
    respondent1deadline = {'respondent1ResponseDeadline': date};
    await testingSupport.updateCaseData(caseId, respondent1deadline);
    console.log('ResponseDeadline updated');
  },

  amendRespondent1PartyEmail: async (caseId, user, email) => {
    const response = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
    const caseData = response.case_data;
    await apiRequest.setupTokens(user);
    const caseDataRespondent1 = {
      respondent1: {
        ...caseData.respondent1,
        partyEmail: email,
      },
    };
    await testingSupport.updateCaseData(caseId, caseDataRespondent1);
    console.log('respondent1PartyEmail updated');
  },

  amendApplicantSolicitor1Email: async (caseId, user, applicantSolicitor1Email) => {
    const response = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
    const caseData = response.case_data;
    await apiRequest.setupTokens(user);
    const caseDataApplicantSolicitor1UserDetails = {
      applicantSolicitor1UserDetails: {
        ...caseData.applicantSolicitor1UserDetails,
        email: applicantSolicitor1Email,
      },
    };
    await testingSupport.updateCaseData(caseId, caseDataApplicantSolicitor1UserDetails);
    console.log('applicantSolicitor1Email updated');
  },

  assertActiveJudgmentDetailsNotPresent: async (caseId) => {
    const response = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
    const caseData = response.case_data;
    expect(caseData).to.not.have.property('activeJudgment');
  },

  submitHwfEventForUser: async (event, user = config.ctscAdmin) => {
    console.log('This is inside submitHwfEventForUser() : ' + caseId);
    let payload = {};
    if (event === config.hwfEvents.updateHWFNumber) {
      payload = hwfPayloads.updateHWFNumber();
    } else if (event === config.hwfEvents.partRemission) {
      payload = hwfPayloads.partRemission();
    } else if (event === config.hwfEvents.fullRemission) {
      payload = hwfPayloads.fullRemission();
    } else if (event === config.hwfEvents.noRemission) {
      payload = hwfPayloads.noRemission();
    } else if (event === config.hwfEvents.moreInfoHWF) {
      payload = hwfPayloads.moreInfoHWF();
    } else if (event === config.hwfEvents.feePayOutcome) {
      payload = hwfPayloads.feePayOutcome();
    } else if (event === config.hwfEvents.invalidHWFRef) {
      payload = hwfPayloads.invalidHWFRef();
    }
    await apiRequest.setupTokens(user);
    eventName = payload['event'];
    caseData = payload['caseData'];
    await assertSubmittedSpecEvent();
    console.log('End of submitHwfEventForUser()');
  },

  createSpecifiedClaim: async (user, multipartyScenario, claimType, carmEnabled = true, partyType, manualPIP = false) => {
    console.log('Creating specified claim');
    eventName = 'CREATE_CLAIM_SPEC';

    caseId = null;
    caseData = {};
    let createClaimSpecData;
    if (claimType === 'FastTrack') {
      console.log('Creating FastTrack claim...');
      createClaimSpecData = data.CREATE_SPEC_CLAIM_FASTTRACK(multipartyScenario);
    } else if (claimType === 'SmallClaims' && partyType){
      console.log('Creating small claims with defendant type...');
      createClaimSpecData = data.CREATE_SPEC_CLAIM_SMALLTRACK(partyType);
    } else {
      console.log('Creating small claims...');
      createClaimSpecData = data.CREATE_SPEC_CLAIM(multipartyScenario);
    }

    await apiRequest.setupTokens(user);
    await apiRequest.startEvent(eventName);
    for (let pageId of Object.keys(createClaimSpecData.userInput)) {
      await assertValidDataSpec(createClaimSpecData, pageId);
    }

    await assertSubmittedSpecEvent('PENDING_CASE_ISSUED');

    const callback = claimSpecData.serviceUpdateDto(caseId, 'paid');
    if (process.env.PROGRESSION_CASE_FILE) {
      const data = await comparisonPaymentData(caseId);
      const issue = data.claimIssuedPBADetails;
      const pence = Number(issue?.fee?.calculatedAmountInPence);
      const reference = issue?.serviceReqReference || issue?.serviceRequestReference;
      if (!reference || !Number.isSafeInteger(pence) || pence <= 0) {
        throw new Error('Missing specified claim service or fee');
      }
      callback.service_request_reference = reference;
      callback.service_request_amount = (pence / 100).toFixed(2);
      callback.payment.payment_amount = pence / 100;
      callback.payment.payment_reference = 'RC-' + require('node:crypto').randomUUID();
      callback.payment.case_reference = data.legacyCaseReference;
      recordComparisonCase(caseId, {issue: reference, legacy: data.legacyCaseReference});
    }
    await apiRequest.paymentUpdate(caseId, '/service-request-update-claim-issued', callback);
    console.log('Service request update sent to callback URL');
    await waitForFinishedBusinessProcess(caseId);

    if (!manualPIP) {
      await assignSpecCase(caseId, multipartyScenario);
    }

    //field is deleted in about to submit callback
    deleteCaseFields('applicantSolicitor1CheckEmail');

    console.log('carmEnabled value is .. ', carmEnabled);
    /* Not needed this anymore as CARM is live, all FTs should be on live cases
    if (!carmEnabled) {
      await apiRequest.setupTokens(config.systemUpdate);
      console.log('carm not enabled, updating submitted date to past for legacy cases');
      const submittedDate = {'submittedDate':'2024-10-28T15:59:50'};
      await testingSupport.updateCaseData(caseId, submittedDate);
      console.log('submitted date update to before carm date for legacy cases');
    }*/
    return caseId;
  },

  createLiPClaim: async (user, claimType, qmEnabled = false, partyType = 'Individual', language, mainClaimWelshEnabled = false, assignDefendant = true) => {
    console.log(' Creating LIP claim');

    const currentDate = new Date();
    let totalClaimAmount;
    let payload;

    if (claimType === 'FastTrack') {
      console.log('FastTrack claim...');
      totalClaimAmount = '15000';
    } else if (claimType === 'Intermediate') {
      console.log('Intermediate track claim...');
      totalClaimAmount = '26000';
    } else if (claimType === 'Multi') {
      console.log('Multi track claim...');
      totalClaimAmount = '150000';
    } else {
      console.log('SmallClaim...');
      totalClaimAmount = '1500';
    }

    let userAuth = await idamHelper.accessToken(user);
    let userId = await idamHelper.userId(userAuth);

    await apiRequest.setupTokens(user);

    if (partyType === 'Company') {
      payload = data.CREATE_LIP_CLAIM_FOR_COMPANY(user, userId, totalClaimAmount);
    } else if (partyType === 'DefendantCompany') {
      payload = data.CREATE_LIP_CLAIM_DEFENDANT_COMPANY(user, userId, totalClaimAmount);
    } else if (partyType === 'DefendantSoleTrader') {
      payload = data.CREATE_LIP_CLAIM_DEFENDANT_SOLE_TRADER(user, userId, totalClaimAmount);
    } else if (partyType === 'SoleTraderVCompany') {
      payload = data.CREATE_LIP_CLAIM_SOLE_TRADER_V_COMPANY(user, userId, totalClaimAmount);
    } else if (partyType === 'IndividualVOrganisation') {
      payload = data.CREATE_LIP_CLAIM_IND_V_ORGANISATION(user, userId, totalClaimAmount);
    } else {
      payload = data.CREATE_LIP_CLAIM(user, userId, totalClaimAmount, language);
    }
    caseId = await apiRequest.startEventForLiPCitizen(payload);
    recordComparisonCase(caseId);
    await waitForFinishedBusinessProcess(caseId, user);

    console.log('qmEnabled flag .. ', qmEnabled);

    if (qmEnabled) {
      await apiRequest.setupTokens(config.systemUpdate);
      console.log('QM not enabled, updating submitted date to past for legacy cases');
      const submittedDate = {'submittedDate':'2025-12-25T15:59:50'};
      await testingSupport.updateCaseData(caseId, submittedDate);
      console.log('submitted date update to after QM date');
    }
    // if (claimType === 'Intermediate' || claimType === 'Multi') {
    //   console.log('updating submitted date for minti case');
    //   await apiRequest.setupTokens(config.systemUpdate);
    //   const submittedDate = {'submittedDate':'2025-03-20T15:59:50'};
    //   await testingSupport.updateCaseData(caseId, submittedDate);
    //   console.log('submitted date update to after minti date');
    // }*/
    await apiRequest.setupTokens(user);
    let newPayload = {
      event: 'CREATE_CLAIM_SPEC_AFTER_PAYMENT',
      caseDataUpdate: {
        'claimIssuedPaymentDetails': {
          'status': 'SUCCESS',
          'reference': 'RC-1234-1234-1234-1234',
        },
        issueDate: currentDate,
        ...(!mainClaimWelshEnabled && {respondent1ResponseDeadline: currentDate}),
      },
    };
    await apiRequest.startEventForCitizen('', caseId, newPayload);
    await waitForTimeout(1000);
    await waitForFinishedBusinessProcess(caseId, user);
    if (!mainClaimWelshEnabled && assignDefendant) {
      await assignSpecCase(caseId, null);
    }
    return caseId;
  },

  submitUploadTranslatedDoc: async (translationDocType, targetCaseId = caseId) => {
    // The dashboard can update before the preceding response workflow finishes.
    // CCD rejects overlapping events and consumes the rejected event token.
    await waitForFinishedBusinessProcess(targetCaseId);
    eventName = 'UPLOAD_TRANSLATED_DOCUMENT';
    await validateUploadTranslatedDoc(translationDocType, targetCaseId);
    await assertSubmittedSpecEvent(undefined, undefined, true, targetCaseId);
    if (translationDocType === 'CLAIM_ISSUE') {
      await assignSpecCase(targetCaseId, null);
    }
  },

  createSpecifiedClaimLRvLR: async (user, multipartyScenario, claimType, carmEnabled = true) => {
    console.log(' Creating specified claim');
    eventName = 'CREATE_CLAIM_SPEC';
    caseId = null;
    caseData = {};
    let createClaimSpecData;
    if (claimType === 'FastTrack') {
      console.log('Creating LRvLR FastTrack claim...');
      createClaimSpecData = data.CREATE_SPEC_CLAIM_FASTTRACKLRvLR(multipartyScenario);
    } else {
      console.log('Creating LRvLR small claims...');
      createClaimSpecData = data.CREATE_SPEC_CLAIMLRvLR(multipartyScenario);
    }

    await apiRequest.setupTokens(user);
    await apiRequest.startEvent(eventName);
    for (let pageId of Object.keys(createClaimSpecData.userInput)) {
      await assertValidDataSpec(createClaimSpecData, pageId);
    }

    await assertSubmittedSpecEvent('PENDING_CASE_ISSUED');

    await apiRequest.paymentUpdate(caseId, '/service-request-update-claim-issued',
      claimSpecData.serviceUpdateDto(caseId, 'paid'));
    console.log('Service request update sent to callback URL');
    await waitForFinishedBusinessProcess(caseId);

    if (claimType !== 'pinInPost') {
      await assignSpecCase(caseId, 'lrvlr');
    }

    console.log('carmEnabled flag .. ', carmEnabled);
    /* Not needed this anymore as CARM is live, all FTs should be on live cases
    if (!carmEnabled) {
      await apiRequest.setupTokens(config.systemUpdate);
      console.log('carm not enabled, updating submitted date to past for legacy cases');
      const submittedDate = {'submittedDate':'2024-10-28T15:59:50'};
      await testingSupport.updateCaseData(caseId, submittedDate);
      console.log('submitted date update to before carm date for legacy cases');
    }*/

    //field is deleted in about to submit callback
    deleteCaseFields('applicantSolicitor1CheckEmail');
    return caseId;
  },

  retrieveCaseData: async (user, caseId) => {
    await apiRequest.setupTokens(user);
    const {case_data} = await apiRequest.fetchCaseDetails(user, caseId);
    return case_data;
  },

  createSDO: async (user, sdoSelectionType = config.sdoSelectionType.judgementSumSelectedYesAssignToSmallClaimsYes) => {
    let createSDOPayload;
    const document = await uploadDocument();
    if (sdoSelectionType === config.sdoSelectionType.judgementSumSelectedYesAssignToSmallClaimsYes) {
      createSDOPayload = createSDOReqPayload.judgementSumSelectedYesAssignToSmallClaimsYes(document);
    } else if (sdoSelectionType === config.sdoSelectionType.judgementSumSelectedYesAssignToSmallClaimsNoDisposalHearing) {
      createSDOPayload = createSDOReqPayload.judgementSumSelectedYesAssignToSmallClaimsNoDisposalHearing(document);
    } else if (sdoSelectionType === config.sdoSelectionType.judgementSumSelectedYesAssignToSmallClaimsNoTrialHearing) {
      createSDOPayload = createSDOReqPayload.judgementSumSelectedYesAssignToSmallClaimsNoTrialHearing(document);
    } else if (sdoSelectionType === config.sdoSelectionType.judgementSumSelectedNoAssignToSmallClaimsYes) {
      createSDOPayload = createSDOReqPayload.judgementSumSelectedNoAssignToSmallClaimsYes(document);
    } else if (sdoSelectionType === config.sdoSelectionType.judgementSumSelectedNoAssignToFastTrackYes) {
      createSDOPayload = createSDOReqPayload.judgementSumSelectedNoAssignToFastTrackYes(document);
    }

    eventName = createSDOPayload['event'];
    caseData = createSDOPayload['caseData'];
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent(config.claimState.CASE_PROGRESSION);
    console.log('End of createSDO()');
  },

  viewAndRespondToDefence: async (user, defenceType = config.defenceType.admitAllPayBySetDate, expectedState, claimType, eaCase = true) => {
    let responsePayload;
    let location;

    if (eaCase === true){
      location = config.eaCourt;
    } else {
      location = config.nonEaCourt;
    }

    if (defenceType === config.defenceType.admitAllPayBySetDate) {
      responsePayload = admitAllClaimantResponse.doNotAcceptAskToPayBySetDate();
    } else if (defenceType === config.defenceType.admitAllPayImmediate) {
      responsePayload = admitAllClaimantResponse.doNotAcceptAskToPayImmediately();
    } else if (defenceType === config.defenceType.admitAllPayByInstallment) {
      responsePayload = admitAllClaimantResponse.doNotAcceptAskToPayByInstallment();
    } else if (defenceType === config.defenceType.partAdmitAmountPaid) {
      responsePayload = partAdmitClaimantResponse.partAdmitAmountPaidButClaimantWantsToProceed();
    } else if (defenceType === config.defenceType.partAdmitHaventPaidPartiallyWantsToPayImmediately) {
      responsePayload = partAdmitClaimantResponse.partAdmitHaventPaidPartiallyWantsToPayImmediatelyButClaimantWantsToProceedWithMediation();
    } else if (defenceType === config.defenceType.partAdmitWithPartPaymentOnSpecificDate) {
      responsePayload = partAdmitClaimantResponse.partAdmitWithPartPaymentOnSpecificDateClaimantWantsToAcceptRepaymentPlanWithFixedCosts();
    } else if (defenceType === config.defenceType.partAdmitWithPartPaymentAsPerInstallmentPlan) {
      responsePayload = partAdmitClaimantResponse.partAdmitWithPartPaymentAsPerPlanClaimantWantsToAcceptRepaymentPlanWithoutFixedCosts();
    } else if (defenceType === config.defenceType.rejectAll) {
      responsePayload = claimantResponse.createClaimantIntendsToProceedResponse(claimType, location);
    } else if (defenceType === config.defenceType.rejectAllAlreadyPaid) {
      responsePayload = rejectAllClaimantResponse.rejectAllAlreadyPaidButClaimantWantsToProceed();
    } else if (defenceType === config.defenceType.rejectAllDisputeAll) {
      responsePayload = rejectAllClaimantResponse.rejectAllDisputeAllButClaimantWantsToProceedWithMediation();
    }
    eventName = responsePayload['event'];
    caseData = responsePayload['caseData'];
    await apiRequest.setupTokens(user);
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(expectedState);
    console.log('End of viewAndRespondToDefence()');
  },

  defendantLRResponse: async (user, response, camundaEvent, expectedState) => {
    await apiRequest.setupTokens(user);

    eventName = 'DEFENDANT_RESPONSE_SPEC';

    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);

    let defendantResponseData = data.DEFENDANT_RESPONSE(response, camundaEvent);

    caseData = returnedCaseData;

    for (let pageId of Object.keys(defendantResponseData.userInput)) {
      await assertValidDataSpec(defendantResponseData, pageId);
    }

    await assertSubmittedSpecEvent('AWAITING_APPLICANT_INTENTION');

    await waitForFinishedBusinessProcess(caseId);

    if (expectedState) {
      const responseData = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
      assert.equal(responseData.state, expectedState);
    }

    deleteCaseFields('respondent1Copy');

    console.log('End of defendantResponse()');
  },

  claimantLipRespondToDefence: async (user, caseId, carmEnabled = true, expectedEndState, mintiTrack = '', eaCase = true) => {
    console.log('This is inside claimantLipRespondToDefence : ' + caseId);
    eventName = 'CLAIMANT_RESPONSE_CUI';
    let payload;
    let location;

    await apiRequest.setupTokens(user);

    if (eaCase === true){
      location = config.eaCourt;
    } else {
      location = config.nonEaCourt;
    }

    if (mintiTrack === 'Intermediate') {
      payload = claimantResponse.createClaimantLipIntendsToProceedResponseIntermediate();
    } else if (mintiTrack === 'Multi') {
      payload = claimantResponse.createClaimantLipIntendsToProceedResponseMulti();
    } else if (carmEnabled) {
      payload = claimantResponse.createClaimantLipIntendsToProceedResponseCarm();
    } else {
      payload = claimantResponse.createClaimantLipIntendsToProceedResponse(location);
    }

    await apiRequest.startEventForCitizen(eventName, caseId, payload);
    await waitForFinishedBusinessProcess(caseId, user);
    if (expectedEndState) {
      const response = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
      assert.equal(response.state, expectedEndState);
    }
    console.log('End of claimantLipRespondToDefence()');
  },

  claimantLrRespondToDefence: async (user, caseId, expectedEndState) => {
    console.log('This is inside performLrRespondToDefence : ' + caseId);

    await apiRequest.setupTokens(user);
    eventName = 'CLAIMANT_RESPONSE_SPEC';

    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);

    let claimantResponseData = rejectAllClaimantResponseCarm.rejectAllDisputeAllButClaimantWantsToProceed_Carm();

    caseData = returnedCaseData;

    for (let pageId of Object.keys(claimantResponseData.userInput)) {
      await assertValidDataSpec(claimantResponseData, pageId);
    }

    await assertSubmittedSpecEvent();
    await waitForFinishedBusinessProcess(caseId, user);
    if (expectedEndState) {
      const response = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
      assert.equal(response.state, expectedEndState);
    }    console.log('End of claimantLrRespondToDefence()');
  },

  enterBreathingSpace: async (user) => {
    const enterBreathingSpacePayload = breathingSpace.enterBreathingSpacePayload();
    eventName = enterBreathingSpacePayload['event'];
    caseData = enterBreathingSpacePayload['caseData'];
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent();
    console.log('End of enterBreathingSpace()');
  },

  mediationSuccessful: async (user) => {
    console.log('This is inside mediationSuccessful : ' + caseId);
    eventName = 'MEDIATION_SUCCESSFUL';

    const mediationSuccessfulPayload = mediation.mediationSuccessfulPayload();

    eventName = mediationSuccessfulPayload['event'];
    caseData = mediationSuccessfulPayload['caseData'];

    await apiRequest.setupTokens(user);

    const document = await testingSupport.uploadDocument();
    caseData = await updateCaseDataWithPlaceholders(caseData, document);

    await assertSubmittedSpecEvent(config.claimState.CASE_STAYED);
    console.log('End of mediationSuccessful()');
  },

  mediationUnsuccessful: async (user, carmEnabled = true, mediationReason) => {
    console.log('This is inside mediationUnsuccessful : ' + caseId);
    eventName = 'MEDIATION_UNSUCCESSFUL';

    const mediationUnsuccessfulPayload = mediation.mediationUnSuccessfulPayload(carmEnabled, mediationReason);
    eventName = mediationUnsuccessfulPayload['event'];
    caseData = mediationUnsuccessfulPayload['caseData'];

    await apiRequest.setupTokens(user);
    const document = await testingSupport.uploadDocument();
    caseData = await updateCaseDataWithPlaceholders(caseData, document);

    await assertSubmittedSpecEvent(config.claimState.JUDICIAL_REFERRAL);
    console.log('End of mediationUnsuccessful()');
  },

  uploadMediationDocumentsCui: async (user, caseId) => {
    console.log('This is inside uploadMediationDocumentsCui : ' + caseId);
    eventName = 'CUI_UPLOAD_MEDIATION_DOCUMENTS';

    const document = await testingSupport.uploadDocumentUser(user);
    let payload;
    if (user === config.claimantCitizenUser) {
      payload = mediationDocumentsCui.uploadMediationDocumentsClaimantOne_Citizen(document);
    } else if (user === config.defendantCitizenUser) {
      payload = mediationDocumentsCui.uploadMediationDocumentsRespondentOne_Citizen(document);
    }
    await apiRequest.setupTokens(user);

    caseData = await updateCaseDataWithPlaceholders(payload, document);
    caseData = await apiRequest.startEventForCitizen(eventName, caseId, caseData);

    await waitForFinishedBusinessProcess(caseId, user);

    console.log('End of uploadMediationDocumentsCui()');
  },

  caseProceedsInCaseman: async (user = config.ctscAdmin) => {
    console.log('This is inside caseProceedsInCaseman: ' + caseId);
    eventName = 'CASE_PROCEEDS_IN_CASEMAN';
    const payload = caseProceedsInCaseman.caseman();
    await apiRequest.setupTokens(user);
    caseData = payload['caseDataUpdate'];
    await waitForFinishedBusinessProcess(caseId);
    await assertSubmittedSpecEvent(config.claimState.PROCEEDS_IN_HERITAGE_SYSTEM);
    console.log('End of caseProceedsInCaseman()');
  },

  settleClaimLip: async (user = config.claimantCitizenUser) => {
    console.log('settleClaimLip for case id ' + caseId);
    eventName = 'LIP_CLAIM_SETTLED';
    const payload = settleClaim.lipClaimSettled();
    await apiRequest.setupTokens(user);
    await apiRequest.startEventForCitizen(eventName, caseId, payload);
    await waitForFinishedBusinessProcess(caseId);
  },

  stayCase: async (user = config.ctscAdmin) => {
    console.log('stayCase for case id ' + caseId);
    await apiRequest.setupTokens(user);
    eventName = 'STAY_CASE';
    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);
    delete returnedCaseData['SearchCriteria'];
    caseData = {...returnedCaseData, ...stayCase.stayCase()};
    await assertSubmittedSpecEvent('CASE_STAYED');
    console.log('End of stayCase()');
  },

  liftStay: async (user = config.ctscAdmin, expectedState = 'AWAITING_RESPONDENT_ACKNOWLEDGEMENT') => {
    console.log('liftStay for case id ' + caseId);
    eventName = 'MANAGE_STAY';
    caseData = manageStay.liftStay();
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent(expectedState);
    console.log('End of liftStay()');
  },

  adjustSubmittedDateForCarm: async (caseId) => {
    console.log('carm not enabled, updating submitted date to past for legacy cases');
    await apiRequest.setupTokens(config.systemUpdate);
    const submittedDate = {'submittedDate':'2024-10-28T15:59:50'};
    await testingSupport.updateCaseData(caseId, submittedDate);
    console.log('submitted date update to before carm date for legacy cases');
  },

  defaultJudgmentSpec: async (user, judgmentBufferEnabled = true) => {
    await apiRequest.setupTokens(user);

    let state;
    let registrationData;
    eventName = 'DEFAULT_JUDGEMENT_SPEC';
    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);
    caseData = returnedCaseData;
    assertContainsPopulatedFields(returnedCaseData);

    let claimIssuedPBADetails = {
      claimIssuedPBADetails: {
        applicantsPbaAccounts: {
          value: {
            code: '66b21c60-aed1-11ed-8aa3-494efce63912',
            label: 'PBAFUNC12345',
          },
          list_items: [
            {
              code: '66b21c60-aed1-11ed-8aa3-494efce63912',
              label: 'PBAFUNC12345',
            },
            {
              code: '66b21c61-aed1-11ed-8aa3-494efce63912',
              label: 'PBA0078095',
            },
          ],
        },
        fee: {
          calculatedAmountInPence: '8000',
          code: 'FEE0205',
          version: '6',
        },
        serviceRequestReference: '2023-1676644996295',
      },
    };
    caseData = update(caseData, claimIssuedPBADetails);

    registrationData = {
      registrationTypeRespondentOne: [
        {
          value: {
            registrationType: 'R',
            judgmentDateTime: dateTime(0),
          },
          id: '9f30e576-f5b7-444f-8ba9-27dabb21d966',
        }],
      registrationTypeRespondentTwo: [],
    };
    state = judgmentBufferEnabled ? 'JUDGMENT_REQUESTED' : 'All_FINAL_ORDERS_ISSUED';
    await validateEventPagesDefaultJudgments(data.DEFAULT_JUDGEMENT_SPEC, 'ONE_V_ONE', false);

    caseData = update(caseData, registrationData);
    await assertSubmittedEvent(state, {
      header: '',
      body: '',
    }, true);

    await waitForFinishedBusinessProcess(caseId);
  },

  uploadMediationDocumentsExui: async (user) => {
    console.log('This is inside uploadMediationDocumentsExui : ' + caseId);
    eventName = 'UPLOAD_MEDIATION_DOCUMENTS';
    await apiRequest.setupTokens(user);

    const document = await testingSupport.uploadDocumentUser(user);
    caseData = await apiRequest.startEvent(eventName, caseId);

    let payload;
    if (user === config.applicantSolicitorUser) {
      payload = mediationDocumentsLr.uploadMediationDocuments('claimant');
    } else if (user === config.defendantSolicitorUser) {
      payload = mediationDocumentsLr.uploadMediationDocuments('defendant');
    }

    payload = await updateCaseDataWithPlaceholders(payload, document);

    for (let pageId of Object.keys(payload.userInput)) {
      await assertValidDataSpec(payload, pageId);
    }

    await assertSubmittedSpecEvent();

    await waitForFinishedBusinessProcess(caseId, user);

    console.log('End of uploadMediationDocumentsExUi()');
  },

  checkUserCaseAccess: async (user, shouldHaveAccess) => {
    console.log(`Checking ${user.email} ${shouldHaveAccess ? 'has' : 'does not have'} access to the case.`);
    const expectedStatus = shouldHaveAccess ? 200 : 403;
    return await fetchCaseDetails(user, caseId, expectedStatus);
  },

  liftBreathingSpace: async (user) => {
    const liftBreathingSpacePayload = breathingSpace.liftBreathingSpacePayload();
    eventName = liftBreathingSpacePayload['event'];
    caseData = liftBreathingSpacePayload['caseData'];
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent();
    console.log('End of liftBreathingSpace()');
  },

  getCaseRef: async () => {
    return caseId;
  },

  cleanUp: async () => {
    await unAssignAllUsers();
  },

  assignToLipDefendant: async (caseId) => {
    await assignCaseRoleToUser(caseId, 'DEFENDANT', config.defendantCitizenUser);
    await addUserCaseMapping(caseId, config.defendantCitizenUser);
  },

  waitUntilClaimIssued: async (targetCaseId, user = config.adminUser, maxAttempts = 30) => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await waitForFinishedBusinessProcess(targetCaseId);
      await apiRequest.setupTokens(user);
      const {case_data} = await apiRequest.fetchCaseDetails(user, targetCaseId);
      if (case_data.issueDate) {
        console.log(`Claim ${targetCaseId} issued on attempt ${attempt}`);
        return;
      }
      console.log(`Claim ${targetCaseId} not yet issued (attempt ${attempt}/${maxAttempts}), waiting...`);
      await waitForTimeout(4000);
    }
    throw new Error(`Claim ${targetCaseId} was not issued after ${maxAttempts} attempts`);
  },

  discontinueClaim: async (user, mpScenario) => {
    console.log('discontinueClaim for case id ' + caseId);
    await apiRequest.setupTokens(user);
    eventName = 'DISCONTINUE_CLAIM_CLAIMANT';

    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);
    delete returnedCaseData['SearchCriteria'];
    caseData = returnedCaseData;

    assertContainsPopulatedFields(returnedCaseData);

    let disposalData = data.DISCONTINUE_CLAIM(mpScenario);
    for (let pageId of Object.keys(disposalData.userInput)) {
      await assertValidDataSpec(disposalData, pageId);
    }

    if (mpScenario === 'TWO_V_ONE') {
      await assertSubmittedSpecEvent('AWAITING_RESPONDENT_ACKNOWLEDGEMENT', {
        header: '# Your claim will be fully discontinued against the specified defendants',
        body: '',
      }, true);
    } else if (mpScenario === 'ONE_V_TWO' || mpScenario === 'ONE_V_ONE_NO_P_NEEDED') {
      await assertSubmittedSpecEvent('CASE_DISCONTINUED', {
        header: '# Your claim has been discontinued',
        body: '',
      }, true);
    } else {
      await assertSubmittedSpecEvent('AWAITING_RESPONDENT_ACKNOWLEDGEMENT', {
        header: '# Your request is being reviewed',
        body: '',
      }, true);
    }
    await waitForFinishedBusinessProcess(caseId);
  },

  settleClaim: async (user) => {
    console.log('settleClaim for case id ' + caseId);
    await apiRequest.setupTokens(user);
    eventName = 'SETTLE_CLAIM_MARK_PAID_FULL';

    let returnedCaseData = await apiRequest.startEvent(eventName, caseId);
    delete returnedCaseData['SearchCriteria'];
    caseData = returnedCaseData;
    let disposalData = data.SETTLE_CLAIM_MARK_PAID_FULL();
    for (let pageId of Object.keys(disposalData.userInput)) {
      await assertValidDataSpec(disposalData, pageId);
    }
    await assertSubmittedSpecEvent('CASE_STAYED', {
      header: '# This claim has been marked as settled',
      body: '',
    }, true);

    await waitForFinishedBusinessProcess(caseId);
  },

  settleClaimCaseworker: async (user, caseId) => {
    console.log('settleClaimCaseworker for case id ' + caseId);
    eventName = 'SETTLE_CLAIM';
    caseData = {settleReason: 'JUDGE_ORDER'};
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent(null, null, false, caseId);
    console.log('End of settleClaimCaseworker()');
  },

  extendResponseDeadline: async (user, caseId, date) => {
    console.log('This is inside extendResponseDeadline: ' + caseId);
    const extendResponseDeadlinePayload = extendResponseDeadline.extendResponseDeadlinePayload();
    eventName = extendResponseDeadlinePayload['event'];
    caseData = {
      ...extendResponseDeadlinePayload['caseData'],
      respondentSolicitor1AgreedDeadlineExtension: date,
    };
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent();
    const responseData = await apiRequest.fetchCaseDetails(config.adminUser, caseId);
    assert.equal(responseData.state, 'AWAITING_RESPONDENT_ACKNOWLEDGEMENT');
    console.log('End of extendResponseDeadline()');
  },

  dismissCase: async (user, caseId) => {
    console.log('This is inside dismissCase: ' + caseId);
    const dismissCasePayload = dismissCase.dismissCasePayload();
    eventName = dismissCasePayload['event'];
    caseData = {...dismissCasePayload['caseData']};
    await apiRequest.setupTokens(user);
    await assertSubmittedSpecEvent('CASE_DISMISSED',
      {header: '# The case has been dismissed', body: '&nbsp;'}, true, caseId);
    console.log('End of dismissCase()');
  },

  setClaimDismissedDeadline: async (user, caseId, date) => {
    await apiRequest.setupTokens(user);
    await testingSupport.updateCaseData(caseId, {claimDismissedDeadline: date});
    console.log('claimDismissedDeadline updated to ' + date);
  },
};

// Functions

const assertValidDataSpec = async (data, pageId) => {
  console.log(`asserting page: ${pageId} has valid data`);

  const userData = data.userInput[pageId];
  caseData = update(caseData, userData);
  const response = await apiRequest.validatePage(
    eventName,
    pageId,
    caseData,
    caseId,
  );
  let responseBody = await response.json();

  assert.equal(response.status, 200);

  if (data.midEventData && data.midEventData[pageId]) {
    checkExpected(responseBody.data, data.midEventData[pageId]);
  }

  if (data.midEventGeneratedData && data.midEventGeneratedData[pageId]) {
    checkGenerated(responseBody.data, data.midEventGeneratedData[pageId]);
  }

  caseData = update(caseData, responseBody.data);
};

const assertContainsPopulatedFields = (returnedCaseData) => {
  for (let populatedCaseField of Object.keys(caseData)) {
    if (populatedCaseField !== 'uiStatementOfTruth') {
      assert.property(returnedCaseData, populatedCaseField);
    }
  }
};

async function updateCaseDataWithPlaceholders(data, document) {
  const placeholders = {
    TEST_DOCUMENT_URL: document.document_url,
    TEST_DOCUMENT_BINARY_URL: document.document_binary_url,
    TEST_DOCUMENT_FILENAME: document.document_filename,
  };

  data = lodash.template(JSON.stringify(data))(placeholders);

  return JSON.parse(data);
}

function update(currentObject, modifications) {
  const modified = {...currentObject};
  for (const key in modifications) {
    if (currentObject[key] && typeof currentObject[key] === 'object') {
      if (Array.isArray(currentObject[key])) {
        modified[key] = modifications[key];
      } else {
        modified[key] = update(currentObject[key], modifications[key]);
      }
    } else {
      modified[key] = modifications[key];
    }
  }
  return modified;
}

function checkExpected(responseBodyData, expected, prefix = '') {
  if (!(responseBodyData) && expected) {
    if (expected) {
      assert.fail('Response' + prefix ? '[' + prefix + ']' : '' + ' is empty but it was expected to be ' + expected);
    } else {
      // null and undefined may reach this point bc typeof null is object
      return;
    }
  }
  for (const key in expected) {
    if (Object.prototype.hasOwnProperty.call(expected, key)) {
      if (typeof expected[key] === 'object') {
        checkExpected(responseBodyData[key], expected[key], key + '.');
      } else {
        assert.equal(responseBodyData[key], expected[key], prefix + key + ': expected ' + expected[key]
          + ' but actual ' + responseBodyData[key]);
      }
    }
  }
}

function checkGenerated(responseBodyData, generated, prefix = '') {
  if (!(responseBodyData)) {
    assert.fail('Response' + prefix ? '[' + prefix + ']' : '' + ' is empty but it was not expected to be');
  }
  for (const key in generated) {
    if (Object.prototype.hasOwnProperty.call(generated, key)) {
      const checkType = function (type) {
        if (type === 'array') {
          assert.isTrue(Array.isArray(responseBodyData[key]),
            'responseBody[' + prefix + key + '] was expected to be an array');
        } else {
          assert.equal(typeof responseBodyData[key], type,
            'responseBody[' + prefix + key + '] was expected to be of type ' + type);
        }
      };
      const checkFunction = function (theFunction) {
        assert.isTrue(theFunction.call(responseBodyData[key], responseBodyData[key]),
          'responseBody[' + prefix + key + '] does not satisfy the condition it should');
      };
      if (typeof generated[key] === 'string') {
        checkType(generated[key]);
      } else if (typeof generated[key] === 'function') {
        checkFunction(generated[key]);
      } else if (typeof generated[key] === 'object') {
        if (generated[key]['type']) {
          checkType(generated[key]['type']);
        }
        if (generated[key]['condition']) {
          checkType(generated[key]['condition']);
        }
        for (const key2 in generated[key]) {
          if (Object.prototype.hasOwnProperty.call(generated, key2) && 'condition' !== key2 && 'type' !== key2) {
            checkGenerated(responseBodyData[key2], generated[key2], key2 + '.');
          }
        }
      }
    }
  }
}

const assertSubmittedSpecEvent = async (expectedState, submittedCallbackResponseContains, hasSubmittedCallback = true, targetCaseId = caseId) => {
  await apiRequest.startEvent(eventName, targetCaseId);

  const response = await apiRequest.submitEvent(eventName, caseData, targetCaseId);
  const responseBody = await response.json();
  assert.equal(response.status, 201);
  if (hasSubmittedCallback && submittedCallbackResponseContains) {
    assert.equal(responseBody.callback_response_status_code, 200);
    assert.include(responseBody.after_submit_callback_response.confirmation_header, submittedCallbackResponseContains.header);
    assert.include(responseBody.after_submit_callback_response.confirmation_body, submittedCallbackResponseContains.body);
  }
  if (eventName === 'CREATE_CLAIM_SPEC') {
    caseId = responseBody.id;
    recordComparisonCase(caseId);
    await addUserCaseMapping(caseId, config.applicantSolicitorUser);
    console.log('Case created: ' + caseId);
  }
  // Claim creation must finish on the newly issued case before the payment callback.
  await waitForFinishedBusinessProcess(eventName === 'CREATE_CLAIM_SPEC' ? caseId : targetCaseId);
  if (expectedState) {
    assert.equal(responseBody.state, expectedState);
  }
};

const assertSubmittedGASpecEvent = async (gaCaseId, expectedState, user, submittedCallbackResponseContains, hasSubmittedCallback = true) => {
  await apiRequest.startEvent(eventName, gaCaseId, 'GENERALAPPLICATION');

  const response = await apiRequest.submitEvent(eventName, caseData, gaCaseId, 'GENERALAPPLICATION');
  const responseBody = await response.json();
  assert.equal(response.status, 201);
  if (hasSubmittedCallback && submittedCallbackResponseContains) {
    assert.equal(responseBody.callback_response_status_code, 200);
    assert.include(responseBody.after_submit_callback_response.confirmation_header, submittedCallbackResponseContains.header);
    assert.include(responseBody.after_submit_callback_response.confirmation_body, submittedCallbackResponseContains.body);
  }
  await waitForGAFinishedBusinessProcess(gaCaseId, user);
  if (expectedState) {
    assert.equal(responseBody.state, expectedState);
  }
};
// Mid event will not return case fields that were already filled in another event if they're present on currently processed event.
// This happens until these case fields are set again as a part of current event (note that this data is not removed from the case).
// Therefore these case fields need to be removed from caseData, as caseData object is used to make assertions
const deleteCaseFields = (...caseFields) => {
  caseFields.forEach(caseField => delete caseData[caseField]);
};

// eslint-disable-next-line no-unused-vars
function assertDynamicListListItemsHaveExpectedLabels(responseBody, dynamicListFieldName, midEventData) {
  const actualDynamicElementLabels = removeUuidsFromDynamicList(responseBody.data, dynamicListFieldName);
  const expectedDynamicElementLabels = removeUuidsFromDynamicList(midEventData, dynamicListFieldName);

  expect(actualDynamicElementLabels).to.deep.equalInAnyOrder(expectedDynamicElementLabels);
}

function removeUuidsFromDynamicList(data, dynamicListField) {
  const dynamicElements = data[dynamicListField].list_items;
  // eslint-disable-next-line no-unused-vars
  return dynamicElements.map(({code, ...item}) => item);
}

const assignSpecCase = async (caseId, type) => {
  if (type === 'lrvlr') {
    await assignCaseRoleToUser(caseId, 'RESPONDENTSOLICITORONE', config.defendantLRCitizenUser);
    await addUserCaseMapping(caseId, config.defendantLRCitizenUser);
  } else {
    await assignCaseRoleToUser(caseId, 'DEFENDANT', config.defendantCitizenUser);
    await addUserCaseMapping(caseId, config.defendantCitizenUser);
  }
};

const validateUploadTranslatedDoc = async (translationDocType, targetCaseId = caseId) => {
  //transform the data
  const document = await uploadDocument();
  const uploadedDocs = uploadTranslatedDoc(document, translationDocType);
  await apiRequest.setupTokens(config.welshAdmin);
  caseData = await apiRequest.startEvent(eventName, targetCaseId);
  for (let pageId of Object.keys(uploadedDocs.userInput)) {
    await assertValidDataSpec(uploadedDocs, pageId);
  }
};

const validateEventPagesDefaultJudgments = async (data, scenario, isDivergent) => {
  //transform the data
  console.log('validateEventPages');
  for (let pageId of Object.keys(data.userInput)) {
    await assertValidDataDefaultJudgments(data, pageId, scenario, isDivergent);
  }
};

const assertValidDataDefaultJudgments = async (data, pageId, scenario, isDivergent) => {
  console.log(`asserting page: ${pageId} has valid data`);
  const userData = data.userInput[pageId];

  caseData = update(caseData, userData);

  const response = await apiRequest.validatePage(
    eventName,
    pageId,
    caseData,
    caseId,
  );
  let responseBody = await response.json();
  responseBody = clearDataForSearchCriteria(responseBody); //Until WA release

  assert.equal(response.status, 200);

  if (pageId === 'defendantDetailsSpec') {
    delete responseBody.data['registrationTypeRespondentOne'];
    delete responseBody.data['registrationTypeRespondentTwo'];
  }
  const defaultJudgementTotal = responseBody.data.defaultJudgementOverallTotal;
  if (defaultJudgementTotal !== undefined) {
    caseData.defaultJudgementOverallTotal = defaultJudgementTotal;
  } else if (caseData.defaultJudgementOverallTotal !== undefined) {
    delete caseData.defaultJudgementOverallTotal;
  }

  if (responseBody.data.repaymentDue !== undefined) {
    const repaymentAsNumber = Number(responseBody.data.repaymentDue);
    if (!Number.isNaN(repaymentAsNumber)) {
      responseBody.data.repaymentDue = repaymentAsNumber.toFixed(2);
    }
  }
  if (pageId === 'paymentConfirmationSpec') {
    if (scenario === 'ONE_V_ONE' || scenario === 'TWO_V_ONE' || (scenario === 'ONE_V_TWO' && isDivergent)) {
      responseBody.data.currentDefendantName = 'Sir John Doe';
    } else {
      responseBody.data.currentDefendantName = 'both defendants';
    }

  } else if (pageId === 'paymentSetDate') {
    responseBody.data.repaymentDue= '1580.00';
  }
  if (pageId === 'paymentSetDate' || pageId === 'paymentType') {
    responseBody.data.currentDatebox = '25 August 2022';
  }
  if (pageId === 'claimPartialPayment') {
    delete responseBody.data['showOldDJFixedCostsScreen'];
    if (scenario === 'ONE_V_ONE' || scenario === 'TWO_V_ONE' || (scenario === 'ONE_V_TWO' && isDivergent)) {
      responseBody.data.currentDefendantName = 'Sir John Doe';
    } else {
      responseBody.data.currentDefendantName = 'both defendants';
    }
  }

  if (pageId === 'fixedCostsOnEntry') {
    if (scenario === 'ONE_V_ONE' || scenario === 'TWO_V_ONE' || (scenario === 'ONE_V_TWO' && isDivergent)) {
      responseBody.data.currentDefendantName = 'Sir John Doe';
    } else {
      responseBody.data.currentDefendantName = 'both defendants';
    }
  }

  try {
    assert.deepEqual(responseBody.data, caseData);
  }
  catch(err) {
    console.error('Validate data is failed due to a mismatch ..', err);
    throw err;
  }
};

const assertSubmittedEvent = async (expectedState, submittedCallbackResponseContains, hasSubmittedCallback = true) => {
  await apiRequest.startEvent(eventName, caseId);

  const response = await apiRequest.submitEvent(eventName, caseData, caseId);
  const responseBody = await response.json();
  assert.equal(response.status, 201);
  assert.equal(responseBody.state, expectedState);
  if (hasSubmittedCallback) {
    assert.equal(responseBody.callback_response_status_code, 200);
    assert.include(responseBody.after_submit_callback_response.confirmation_header, submittedCallbackResponseContains.header);
    if(submittedCallbackResponseContains.body) {
      assert.include(responseBody.after_submit_callback_response.confirmation_body, submittedCallbackResponseContains.body);
    }
  }
};

const clearDataForSearchCriteria = (responseBody) => {
  delete responseBody.data['SearchCriteria'];
  return responseBody;
};

const waitForTimeout = async (ms) => {
  return new Promise(resolve => setTimeout(resolve, ms));
};
