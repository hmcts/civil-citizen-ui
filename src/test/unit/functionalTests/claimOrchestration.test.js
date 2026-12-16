jest.mock('../../config', () => ({
  url: {civilService: 'https://civil.test', authProviderApi: 'https://auth.test', ccdDataStore: 'https://ccd.test'},
  definition: {jurisdiction: 'CIVIL'},
  s2s: {secret: 'synthetic', microservice: 'civil_service'},
  applicantSolicitorUser: {email: 'worker@example.test', token: 'worker-token'},
  defendantCitizenUser: {email: 'defendant@example.test', token: 'defendant-token'},
  systemUpdate: {token: 'system-token'},
  adminUser: {token: 'admin-token'},
  defenceType: {
    rejectAllIntermediateTrackMinti: 'intermediate', rejectAllMultiTrackMinti: 'multi',
    rejectAllDisputeAllWithIndividualInvalidMediationDate: 'invalid-date',
  },
}));
jest.mock('totp-generator', () => ({TOTP: {generate: async () => ({otp: '123456'})}}));
jest.mock('../../functionalTests/specClaimHelpers/api/idamHelper', () => ({
  accessToken: async user => user.token,
  userId: async token => ({
    'claimant-token': 'claimant-id',
    'defendant-token': 'defendant-id',
    'worker-token': 'worker-id',
    'admin-token': 'admin-id',
    'system-token': 'system-id',
  })[token],
}));
jest.mock('../../functionalTests/specClaimHelpers/api/testingSupport', () => ({
  waitForFinishedBusinessProcess: jest.fn(), updateCaseData: jest.fn(),
  assignCaseToDefendant: jest.fn(),
}));

const config = require('../../config');
const support = require('../../functionalTests/specClaimHelpers/api/testingSupport');
const spec = require('../../functionalTests/specClaimHelpers/fixtures/events/createClaimSpec');
const api = require('../../functionalTests/specClaimHelpers/api/apiRequest');
const steps = require('../../functionalTests/specClaimHelpers/api/steps');

const original = process.env;
const claimant = {email: 'claimant@example.test', token: 'claimant-token'};
const issued = 'issued-claim';
const ccd = 'https://ccd.test/caseworkers/worker-id/jurisdictions/CIVIL/case-types/CIVIL';
let events;

beforeEach(() => {
  process.env = {...original, UNASSIGN_CASES: 'false'};
  jest.resetAllMocks();
  jest.useFakeTimers({now: new Date('2026-05-01T00:00:00Z')});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected setup request'));
  events = [];
  support.assignCaseToDefendant.mockImplementation(async (id, role, user) => events.push(['assign', id, role, user.token]));
  support.waitForFinishedBusinessProcess.mockImplementation(async id => {
    events.push(['wait', id]);
    await new Promise(resolve => setTimeout(resolve, 20));
    events.push(['finished', id]);
  });
});

afterEach(() => {
  process.env = original;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function prepareSpecified({validationStatus = 200, paymentStatus = 200} = {}) {
  jest.spyOn(spec, 'createClaim').mockReturnValue({
    userInput: {Party: {party: {name: 'Party'}}, Amount: {amount: 1500}},
  });
  let tokens = 0;
  fetch.mockImplementation(async (url, options) => {
    if (url === 'https://auth.test/lease') return new Response('worker-service-token');
    if (url === ccd + '/event-triggers/CREATE_CLAIM_SPEC/token') {
      const token = ++tokens === 1 ? 'validation-token' : 'submission-token';
      events.push(['token', token]);
      return Response.json({token, case_details: {}});
    }
    const body = JSON.parse(options.body);
    if (url.startsWith(ccd + '/validate?pageId=CREATE_CLAIM_SPEC')) {
      const page = url.split('CREATE_CLAIM_SPEC')[1];
      events.push(['validate', page, options.method, body.event?.id, body.event_token, body.data]);
      const data = page === 'Party' ? {party: {validated: true}} : {amountValidated: true};
      return Response.json({data}, {status: validationStatus});
    }
    if (url === ccd + '/cases') {
      events.push(['submit', options.method, body.event?.id, body.event_token, body.data, options.headers.Authorization]);
      return Response.json({id: issued, state: 'PENDING_CASE_ISSUED'}, {status: 201});
    }
    if (url === 'https://civil.test/service-request-update-claim-issued') {
      events.push(['callback', body.ccd_case_number, options.method, body.service_request_status]);
      await new Promise(resolve => setTimeout(resolve, 20));
      events.push(['callback response', body.ccd_case_number, paymentStatus]);
      return Response.json({}, {status: paymentStatus});
    }
    throw new Error('Unexpected specified claim request');
  });
}

const createSpecified = manual => steps.createSpecifiedClaim(config.applicantSolicitorUser, null, 'SmallClaims', true, undefined, manual);

it.each([false, true])('merges CCD pages, refreshes the token and waits on both sides of payment (manual PIN %s)', async manual => {
  prepareSpecified();
  const creating = createSpecified(manual);
  await jest.runAllTimersAsync();
  await expect(creating).resolves.toBe(issued);
  const merged = {party: {name: 'Party', validated: true}, amount: 1500};
  expect(events.slice(0, 5)).toEqual([
    ['token', 'validation-token'],
    ['validate', 'Party', 'POST', 'CREATE_CLAIM_SPEC', 'validation-token', {party: {name: 'Party'}}],
    ['validate', 'Amount', 'POST', 'CREATE_CLAIM_SPEC', 'validation-token', merged],
    ['token', 'submission-token'],
    ['submit', 'POST', 'CREATE_CLAIM_SPEC', 'submission-token', {...merged, amountValidated: true}, 'Bearer worker-token'],
  ]);
  // Only the initial workflow wait can still capture the pre-submission null reference.
  const initialWait = events[5]?.[1] === null ? [['wait', null], ['finished', null]] : [];
  expect(events.slice(5)).toEqual([
    ...initialWait,
    ['wait', issued], ['finished', issued], ['callback', issued, 'PUT', 'paid'], ['callback response', issued, 200],
    ['wait', issued], ['finished', issued],
    ...(manual ? [] : [['assign', issued, 'DEFENDANT', 'defendant-token']]),
  ]);
});

it('stops on rejected page validation before submission or payment', async () => {
  prepareSpecified({validationStatus: 422});
  const rejected = expect(createSpecified(false)).rejects.toThrow(/Expected status: 200, actual status: 422/);
  await jest.runAllTimersAsync();
  await rejected;
  expect(events[1]).toEqual(['validate', 'Party', 'POST', 'CREATE_CLAIM_SPEC', 'validation-token', {party: {name: 'Party'}}]);
  expect(events.map(([operation]) => operation)).not.toContain('submit');
  expect(events.map(([operation]) => operation)).not.toContain('callback');
  expect(support.assignCaseToDefendant).not.toHaveBeenCalled();
});

it('stops before the next workflow wait and assignment when the payment callback fails', async () => {
  prepareSpecified({paymentStatus: 503});
  const rejected = expect(createSpecified(false)).rejects.toThrow(/Expected status: 200, actual status: 503/);
  await jest.runAllTimersAsync();
  await rejected;
  expect(events.at(-1)).toEqual(['callback response', issued, 503]);
  expect(events.filter(([action, id]) => action === 'wait' && id === issued)).toHaveLength(1);
  expect(support.assignCaseToDefendant).not.toHaveBeenCalled();
});

function prepareCitizenClaim() {
  const realSupport = jest.requireActual('../../functionalTests/specClaimHelpers/api/testingSupport');
  support.updateCaseData.mockImplementation((...args) => {
    events.push(['ambient', api.getTokens().userId]);
    return realSupport.updateCaseData(...args);
  });
  let lease = 0;
  fetch.mockImplementation(async (url, options) => {
    if (url === 'https://auth.test/lease') return new Response('lease-' + ++lease);
    const body = JSON.parse(options.body);
    if (url === 'https://civil.test/testing-support/case/issued-claim') {
      events.push(['backdate', options.method, options.headers.Authorization, options.headers.ServiceAuthorization, body]);
      return Response.json({});
    }
    if (url === 'https://civil.test/cases/draft/citizen/claimant-id/event') {
      events.push([body.event, body.caseDataUpdate.totalClaimAmount,
        body.caseDataUpdate.respondent1.type, body.caseDataUpdate.claimantUserDetails, options.headers.Authorization]);
      return Response.json({id: issued});
    }
    if (url === 'https://civil.test/cases/issued-claim/citizen/claimant-id/event') {
      events.push([body.event, options.headers.Authorization, body.caseDataUpdate.claimIssuedPaymentDetails.status,
        Boolean(body.caseDataUpdate.respondent1ResponseDeadline)]);
      return Response.json({case_data: {}});
    }
    throw new Error('Unexpected citizen request');
  });
}

it.each([
  ['Intermediate', '26000'], ['Multi', '150000'],
])('issues the %s company claim after backdating and restoring the citizen', async (track, amount) => {
  prepareCitizenClaim();
  const creating = steps.createLiPClaim(claimant, track, true, 'DefendantCompany');
  await jest.runAllTimersAsync();
  await expect(creating).resolves.toBe(issued);
  expect(support.waitForFinishedBusinessProcess.mock.calls).toStrictEqual([[issued, claimant], [issued, claimant]]);
  expect(events).toEqual([
    ['CREATE_LIP_CLAIM', amount, 'COMPANY',
      {id: 'claimant-id', email: claimant.email}, 'Bearer claimant-token'], ['wait', issued], ['finished', issued],
    ['ambient', 'system-id'], ['backdate', 'PUT', 'Bearer worker-token', 'lease-3', {submittedDate: '2025-12-25T15:59:50'}],
    ['CREATE_CLAIM_SPEC_AFTER_PAYMENT', 'Bearer claimant-token', 'SUCCESS', true],
    ['wait', issued], ['finished', issued],
    ['assign', issued, 'DEFENDANT', 'defendant-token'],
  ]);
});

it('issues a citizen claim without backdating or assigning the defendant before security-code linking', async () => {
  prepareCitizenClaim();
  const creating = steps.createLiPClaim(claimant, 'SmallClaims', false, 'Individual', undefined, false, false);
  await jest.runAllTimersAsync();
  await expect(creating).resolves.toBe(issued);
  expect(support.waitForFinishedBusinessProcess.mock.calls).toStrictEqual([[issued, claimant], [issued, claimant]]);
  expect(events).toEqual([
    ['CREATE_LIP_CLAIM', '1500', 'INDIVIDUAL', {id: 'claimant-id', email: claimant.email}, 'Bearer claimant-token'],
    ['wait', issued], ['finished', issued],
    ['CREATE_CLAIM_SPEC_AFTER_PAYMENT', 'Bearer claimant-token', 'SUCCESS', true],
    ['wait', issued], ['finished', issued],
  ]);
  expect(support.updateCaseData).not.toHaveBeenCalled();
  expect(support.assignCaseToDefendant).not.toHaveBeenCalled();
});

it('stops after a workflow incident before attempting issuance or assignment', async () => {
  fetch.mockResolvedValueOnce(new Response('service-token')).mockResolvedValueOnce(Response.json({id: issued}));
  support.waitForFinishedBusinessProcess.mockRejectedValueOnce(new Error('Workflow incident'));
  await expect(steps.createLiPClaim(claimant, 'SmallClaims', true)).rejects.toThrow('Workflow incident');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(support.updateCaseData).not.toHaveBeenCalled();
  expect(support.assignCaseToDefendant).not.toHaveBeenCalled();
});

function citizenTransport(state = 'AWAITING_APPLICANT_INTENTION', status = 200) {
  fetch.mockImplementation(async (url, options) => {
    if (url === 'https://auth.test/lease') return new Response('service-token');
    const auth = options.headers.Authorization;
    if (url === 'https://ccd.test/caseworkers/admin-id/jurisdictions/CIVIL/case-types/CIVIL/cases/issued-claim') {
      events.push(['read', options.method, auth]);
      return Response.json({state});
    }
    const {event, caseDataUpdate} = JSON.parse(options.body);
    events.push([event, options.method, url, auth, options.headers.ServiceAuthorization, caseDataUpdate]);
    return status === 500 ? new Response('invalid date', {status}) : Response.json({case_data: {}});
  });
}

it.each([
  ['Intermediate', 'intermediate', 26000], ['Multi', 'multi', 150000],
])('orchestrates both sides of the %s company defence and independently reads the end state', async (track, type, amount) => {
  citizenTransport();
  const defence = steps.performCitizenResponse(config.defendantCitizenUser, issued, track, type, 'DefendantCompany');
  await jest.runAllTimersAsync();
  await defence;
  const reply = steps.claimantLipRespondToDefence(claimant, issued, true, 'AWAITING_APPLICANT_INTENTION', track);
  await jest.runAllTimersAsync();
  await reply;
  expect(support.waitForFinishedBusinessProcess.mock.calls).toStrictEqual([[issued], [issued, claimant]]);
  expect(events).toEqual([
    ['DEFENDANT_RESPONSE_CUI', 'POST', 'https://civil.test/cases/issued-claim/citizen/defendant-id/event',
      'Bearer defendant-token', 'service-token', expect.objectContaining({
        respondent1: expect.objectContaining({type: 'COMPANY'}), totalClaimAmount: amount, respondent1ClaimResponseTypeForSpec: 'FULL_DEFENCE',
      })],
    ['wait', issued], ['finished', issued],
    ['CLAIMANT_RESPONSE_CUI', 'POST', 'https://civil.test/cases/issued-claim/citizen/claimant-id/event',
      'Bearer claimant-token', 'service-token', expect.objectContaining({
        applicant1ProceedWithClaim: 'Yes', applicant1SettleClaim: 'No',
        specApplicant1DQDisclosureOfElectronicDocuments: expect.objectContaining({
          reachedAgreement: 'No', agreementLikely: track === 'Intermediate' ? 'No' : 'Yes',
        }),
      })],
    ['wait', issued], ['finished', issued], ['read', 'GET', 'Bearer admin-token'],
  ]);
  const costs = events[3][5].applicant1DQFixedRecoverableCostsIntermediate;
  if (track === 'Intermediate') {
    expect(costs).toMatchObject({isSubjectToFixedRecoverableCostRegime: 'Yes', band: 'BAND_1', complexityBandingAgreed: 'No'});
  } else {
    expect(costs).toBeUndefined();
  }
});

it('rejects the wrong CCD state even when the citizen event and workflow succeeded', async () => {
  citizenTransport('WRONG');
  const rejected = expect(steps.claimantLipRespondToDefence(claimant, issued, true, 'AWAITING_APPLICANT_INTENTION', 'Multi'))
    .rejects.toThrow(/AWAITING_APPLICANT_INTENTION/);
  await jest.runAllTimersAsync();
  await rejected;
  expect(events.at(-1)).toEqual(['read', 'GET', 'Bearer admin-token']);
});

it('forwards the expected invalid mediation date rejection and skips workflow polling', async () => {
  citizenTransport(undefined, 500);
  const response = steps.performCitizenResponse(config.defendantCitizenUser, issued, 'SmallClaims', 'invalid-date', undefined, 'ENGLISH', 'ENGLISH', 500);
  await jest.runAllTimersAsync();
  await expect(response).resolves.toBeUndefined();
  expect(events).toEqual([['DEFENDANT_RESPONSE_CUI', 'POST', 'https://civil.test/cases/issued-claim/citizen/defendant-id/event',
    'Bearer defendant-token', 'service-token', expect.any(Object)]]);
  expect(events[0][5].respondent1LiPResponseCarm.unavailableDatesForMediation[0].value.fromDate).toBe('2026-10-48');
  expect(support.waitForFinishedBusinessProcess).not.toHaveBeenCalled();
});
