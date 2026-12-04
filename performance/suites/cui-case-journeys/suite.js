import http from 'k6/http';
import exec from 'k6/execution';
import {check} from 'k6';
import {Counter, Rate, Trend} from 'k6/metrics';
import {environment, setting} from '../../core/environment.js';
import {buildOptions, clamp, peakMultiplier, profileNamed} from '../../core/load.js';
import {createCitizens, deleteCitizens, login} from '../../core/idam.js';
import {summaryOutputs} from '../../core/summary.js';
import {getPage, clearCookies} from '../cui-journeys/web.js';
import {signInTolerant} from './session.js';
import {journeyEndpoints, JOURNEY_STEPS} from '../cui-journeys/journey.js';
import {CLAIM_STEPS, claimEndpoints, submitClaim} from './claim.js';
import {CLAIMANT_PAGES, DEFENDANT_PAGES, responseEndpoints, walkResponse} from './cases.js';

// Assumed 1x rates: no NFR was given for CUI itself.
const NFR_PER_SECOND = {claim_submit: 0.05, claimant_case_dashboard: 1, defendant_case_dashboard: 1, defendant_response: 0.2};
const SESSION_REFRESH_MS = Number(setting('SESSION_REFRESH_MS', 10 * 60 * 1000));
const CLAIM_PAGES = JOURNEY_STEPS.length + CLAIM_STEPS.length + 1;

// Cases seeded before the run by seed.js (hooks.sh runs it). Missing file = case streams are left out, so claim_submit can still run.
let seeded = [];
try {
  seeded = JSON.parse(open('./data/cases.json')).cases;
} catch (error) {
  seeded = [];
}
const HAVE_CASES = seeded.length > 0;

const ENDPOINTS = [
  ...journeyEndpoints(), ...claimEndpoints(),
  ...(HAVE_CASES ? [...CLAIMANT_PAGES, ...DEFENDANT_PAGES].map(page => page.endpoint).concat(responseEndpoints()) : []),
  'sign_in_start', 'sign_in_email_page', 'sign_in_email', 'sign_in_password_page', 'sign_in_password', 'sign_in_callback',
];

const peak = peakMultiplier(profileNamed(environment.profile));
const vusFor = (perSecond, secondsEach, min, cap) => clamp(Math.ceil(perSecond * peak * secondsEach) + 2, min, cap);
const claimVUs = vusFor(NFR_PER_SECOND.claim_submit, 40, 3, 60);
const claimantVUs = vusFor(NFR_PER_SECOND.claimant_case_dashboard, 3, 3, 60);
const defendantVUs = vusFor(NFR_PER_SECOND.defendant_case_dashboard, 3, 3, 60);
const responseVUs = vusFor(NFR_PER_SECOND.defendant_response, 15, 3, 60);

const META = {
  suite: 'cui-case-journeys',
  title: 'CUI case journeys',
  service: 'civil-citizen-ui',
  trafficType: 'cui',
  endpoints: ENDPOINTS,
  keyEndpoints: ['claimant_case_dashboard', 'defendant_case_dashboard', 'claim_check_answers_post'],
  control: {endpoint: 'control_health', description: 'GET /health: CUI answering without any downstream call'},
  events: [],
  highlights: [
    {metric: 'claim_page_duration', kind: 'trend', label: 'Claim page (GET page, POST form)', nfr: true},
    {metric: 'claim_submit_duration', kind: 'trend', label: `Claim submitted, up to the fee page (${CLAIM_PAGES} pages)`, countLabel: 'Completed'},
    {metric: 'response_page_duration', kind: 'trend', label: 'Defendant response page (GET page, POST form)', nfr: true},
    {metric: 'response_duration', kind: 'trend', label: `Defendant response walk (6 pages, not submitted)`, countLabel: 'Completed'},
    {metric: 'claim_failures', kind: 'count', label: 'Claim journeys that stopped early (page missing or form rejected)'},
    {metric: 'response_failures', kind: 'count', label: 'Response walks that stopped early'},
    {metric: 'dashboard_home_500', kind: 'count', label: 'Sign-ins whose landing /dashboard answered 500 (citizen has a claim)'},
    {metric: 'sign_in_failures', kind: 'count', label: 'Sign-ins that did not end on the dashboard'},
  ],
  database: null,
  nfrSource: 'ASSUMPTION: no NFR was given for CUI. 1x is 0.05 claims submitted/s, 1 claimant case dashboard visit/s (2 pages), 1 defendant case dashboard visit/s (2 pages) and 0.2 defendant response walks/s.',
  traffic: [
    {name: 'claim_submit', perSecondAt1x: NFR_PER_SECOND.claim_submit, description: `a signed-in claimant takes a claim from the language page to check your answers, submits it and opens the fee page (${CLAIM_PAGES} pages); no card details are entered`},
    ...(HAVE_CASES ? [
      {name: 'claimant_case_dashboard', perSecondAt1x: NFR_PER_SECOND.claimant_case_dashboard, description: 'the claimant of a seeded issued case opens the case dashboard and the defendant information page'},
      {name: 'defendant_case_dashboard', perSecondAt1x: NFR_PER_SECOND.defendant_case_dashboard, description: 'the defendant of a seeded issued case opens the case dashboard and the claimant information page'},
      {name: 'defendant_response', perSecondAt1x: NFR_PER_SECOND.defendant_response, description: 'the defendant walks the response pages for a seeded case: task list, your details, date of birth, response type (reject all), why, defence; never submitted'},
    ] : []),
    {name: 'control', perSecondAt1x: 1, description: 'GET /health, no downstream service'},
  ],
};

const streams = {claim_submit: {exec: 'claimSubmit', perSecond: NFR_PER_SECOND.claim_submit, maxVUs: claimVUs}};
if (HAVE_CASES) {
  streams.claimant_case_dashboard = {exec: 'claimantDashboard', perSecond: NFR_PER_SECOND.claimant_case_dashboard, maxVUs: claimantVUs};
  streams.defendant_case_dashboard = {exec: 'defendantDashboard', perSecond: NFR_PER_SECOND.defendant_case_dashboard, maxVUs: defendantVUs};
  streams.defendant_response = {exec: 'defendantResponse', perSecond: NFR_PER_SECOND.defendant_response, maxVUs: responseVUs};
}

export const options = Object.assign(buildOptions({
  profileName: environment.profile,
  nfrMs: environment.nfrMs,
  trafficType: META.trafficType,
  streams,
  endpoints: ENDPOINTS,
  keyEndpoints: META.keyEndpoints,
  control: {exec: 'control', perMinute: 60},
  extraThresholds: {
    claim_page_duration: [`p(95)<${environment.nfrMs}`],
    response_page_duration: [`p(95)<${environment.nfrMs}`],
    claim_submit_duration: ['max>=0'],
    response_duration: ['max>=0'],
    claim_failures: ['count>=0'],
    response_failures: ['count>=0'],
    sign_in_failures: ['count>=0'],
    dashboard_home_500: ['count>=0'],
  },
}), {noCookiesReset: true});

const claimPageDuration = new Trend('claim_page_duration', true);
const claimSubmitDuration = new Trend('claim_submit_duration', true);
const responsePageDuration = new Trend('response_page_duration', true);
const responseDuration = new Trend('response_duration', true);
const claimFailures = new Counter('claim_failures');
const responseFailures = new Counter('response_failures');
const signInFailures = new Counter('sign_in_failures');
const sessionLost = new Counter('session_lost');
const sessionsStarted = new Rate('sessions_started');

// Per-VU session state (module scope is per VU in k6)
const session = {email: null, since: 0};

const ensureSession = (email) => {
  const stale = Date.now() - session.since > SESSION_REFRESH_MS;
  if (session.email === email && !stale) {
    return true;
  }
  clearCookies();
  const ok = signInTolerant(email, META.trafficType);
  sessionsStarted.add(ok);
  if (!ok) {
    signInFailures.add(1);
    session.email = null;
    return false;
  }
  session.email = email;
  session.since = Date.now();
  return true;
};

// a VU keeps one seeded case (and its citizen's session) for the whole run
const myCase = () => seeded[exec.vu.idInTest % seeded.length];

const visit = (pages, caseId) => {
  for (const page of pages) {
    const response = getPage(`${environment.target}${page.path(caseId)}`, {endpoint: page.endpoint, type: META.trafficType});
    if (response.status === 302) {
      sessionLost.add(1);
      session.email = null;
      return;
    }
  }
};

export function setup() {
  const target = environment.target;
  const health = http.get(`${target}/health`, {tags: {type: 'setup', name: 'health'}, timeout: '30s'});
  if (health.status !== 200) {
    throw new Error(`${target}/health returned ${health.status}; is the environment up and the VPN connected?`);
  }
  const adminToken = login(environment, environment.idamAdminUser);
  const claimants = createCitizens(environment, adminToken, claimVUs, 'cuic');
  console.log(`setup: ${claimants.length} claim citizens, ${seeded.length} seeded cases`);
  return {adminToken, claimants};
}

export function claimSubmit(data) {
  if (!ensureSession(data.claimants[exec.vu.idInTest % data.claimants.length].email)) {
    return;
  }
  const started = Date.now();
  if (submitClaim(META.trafficType, ms => claimPageDuration.add(ms))) {
    claimSubmitDuration.add(Date.now() - started);
  } else {
    claimFailures.add(1);
  }
}

export function claimantDashboard() {
  const mine = myCase();
  if (ensureSession(mine.claimant)) {
    visit(CLAIMANT_PAGES, mine.caseId);
  }
}

export function defendantDashboard() {
  const mine = myCase();
  if (ensureSession(mine.defendant)) {
    visit(DEFENDANT_PAGES, mine.caseId);
  }
}

export function defendantResponse() {
  const mine = myCase();
  if (!ensureSession(mine.defendant)) {
    return;
  }
  const started = Date.now();
  if (walkResponse(META.trafficType, mine.caseId, ms => responsePageDuration.add(ms))) {
    responseDuration.add(Date.now() - started);
  } else {
    responseFailures.add(1);
  }
}

export function control() {
  const response = http.get(`${environment.target}/health`, {
    tags: {name: META.control.endpoint, endpoint: META.control.endpoint, type: 'control'},
    responseCallback: http.expectedStatuses(200),
    timeout: '30s',
  });
  check(response, {[`${META.control.endpoint} returns 200`]: r => r.status === 200}, {type: 'control'});
}

export function teardown(data) {
  // The claims submitted stay in CCD (cases cannot be deleted); only the throwaway claimants are removed here.
  // Seeded citizens are kept for the next run: node performance/suites/cui-case-journeys/seed.js cleanup
  deleteCitizens(environment, data.adminToken, data.claimants.map(citizen => citizen.email));
}

export function handleSummary(data) {
  return summaryOutputs(data, META, environment);
}
