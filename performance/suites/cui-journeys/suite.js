import http from 'k6/http';
import exec from 'k6/execution';
import {check} from 'k6';
import {Counter, Rate, Trend} from 'k6/metrics';
import {environment, setting} from '../../core/environment.js';
import {buildOptions, clamp, peakMultiplier, profileNamed} from '../../core/load.js';
import {createCitizens, deleteCitizens, login} from '../../core/idam.js';
import {summaryOutputs} from '../../core/summary.js';
import {getPage, signIn, clearCookies} from './web.js';
import {JOURNEY_STEPS, journeyEndpoints, walkJourney} from './journey.js';

// Assumed 1x rates: no NFR was supplied for CUI itself.
const NFR_PER_SECOND = {public_pages: 5, dashboard: 3, journeys: 0.45, sign_ins: 0.5};
const PAGE_CYCLES_PER_JOURNEY = JOURNEY_STEPS.length;
const SESSION_REFRESH_MS = Number(setting('SESSION_REFRESH_MS', 10 * 60 * 1000));

const PUBLIC_PAGES = [
  {endpoint: 'public_eligibility_start', path: '/eligibility'},
  {endpoint: 'public_eligible', path: '/eligibility/eligible'},
  {endpoint: 'public_terms', path: '/terms-and-conditions'},
  {endpoint: 'public_contact_us', path: '/contact-us'},
  {endpoint: 'public_privacy_policy', path: '/privacy-policy'},
];

const SIGN_IN_ENDPOINTS = ['sign_in_start', 'sign_in_email_page', 'sign_in_email', 'sign_in_password_page', 'sign_in_password', 'sign_in_callback'];
const ENDPOINTS = [...PUBLIC_PAGES.map(page => page.endpoint), 'dashboard', ...journeyEndpoints(), ...SIGN_IN_ENDPOINTS];

const peak = peakMultiplier(profileNamed(environment.profile));
const vusFor = (perSecond, secondsEach, min, cap) => clamp(Math.ceil(perSecond * peak * secondsEach) + 2, min, cap);
const journeyVUs = vusFor(NFR_PER_SECOND.journeys, 20, 4, 120);
const dashboardVUs = vusFor(NFR_PER_SECOND.dashboard, 2, 3, 60);
const signInVUs = vusFor(NFR_PER_SECOND.sign_ins, 8, 3, 60);
const publicVUs = vusFor(NFR_PER_SECOND.public_pages, 1, 3, 60);
// one citizen per possible VU of each stream, so two VUs rarely edit the same draft
const journeyPool = journeyVUs;
const dashboardPool = dashboardVUs;
const signInPool = signInVUs;

const META = {
  suite: 'cui-journeys',
  title: 'CUI journeys',
  service: 'civil-citizen-ui',
  trafficType: 'cui',
  endpoints: ENDPOINTS,
  keyEndpoints: ['dashboard', 'claimant_details_post', 'sign_in_callback'],
  control: {endpoint: 'control_health', description: 'GET /health: CUI answering without any downstream call'},
  events: [],
  highlights: [
    {metric: 'journey_page_duration', kind: 'trend', label: 'Journey page (GET page, POST form)', nfr: true},
    {metric: 'journey_duration', kind: 'trend', label: `Claim draft journey (${PAGE_CYCLES_PER_JOURNEY} pages)`, countLabel: 'Completed'},
    {metric: 'sign_in_duration', kind: 'trend', label: 'Full sign-in (CUI to IDAM and back)', countLabel: 'Sign-ins'},
    {metric: 'journey_failures', kind: 'count', label: 'Journeys that stopped early (page missing or form rejected)'},
    {metric: 'sign_in_failures', kind: 'count', label: 'Sign-ins that did not end on the dashboard'},
  ],
  database: null,
  nfrSource: 'ASSUMPTION: no NFR was given for CUI. 1x is 5 public pages/s, 3 dashboard loads/s, 4 claim page cycles/s (0.45 journeys/s of 9 pages) and 0.5 fresh sign-ins/s.',
  traffic: [
    {name: 'public_pages', perSecondAt1x: NFR_PER_SECOND.public_pages, description: 'public pages with no session: eligibility start, eligible, terms and conditions, contact us, privacy policy'},
    {name: 'dashboard', perSecondAt1x: NFR_PER_SECOND.dashboard, description: 'GET /dashboard as a signed-in citizen with no claims'},
    {name: 'journeys', perSecondAt1x: NFR_PER_SECOND.journeys, description: `claim draft: eligibility, language, task list, then ${PAGE_CYCLES_PER_JOURNEY} Prepare your claim pages (GET and POST each), about ${(NFR_PER_SECOND.journeys * PAGE_CYCLES_PER_JOURNEY).toFixed(1)} page cycles/s`},
    {name: 'sign_ins', perSecondAt1x: NFR_PER_SECOND.sign_ins, description: 'full fresh sign-in through IDAM with an empty cookie jar'},
    {name: 'control', perSecondAt1x: 1, description: 'GET /health, no downstream service'},
  ],
};

export const options = Object.assign(buildOptions({
  profileName: environment.profile,
  nfrMs: environment.nfrMs,
  trafficType: META.trafficType,
  streams: {
    public_pages: {exec: 'publicPages', perSecond: NFR_PER_SECOND.public_pages, maxVUs: publicVUs},
    dashboard: {exec: 'dashboard', perSecond: NFR_PER_SECOND.dashboard, maxVUs: dashboardVUs},
    journeys: {exec: 'journeys', perSecond: NFR_PER_SECOND.journeys, maxVUs: journeyVUs},
    sign_ins: {exec: 'signIns', perSecond: NFR_PER_SECOND.sign_ins, maxVUs: signInVUs},
  },
  endpoints: ENDPOINTS,
  keyEndpoints: META.keyEndpoints,
  control: {exec: 'control', perMinute: 60},
  extraThresholds: {
    journey_page_duration: [`p(95)<${environment.nfrMs}`],
    journey_duration: ['max>=0'],
    sign_in_duration: ['max>=0'],
    journey_failures: ['count>=0'],
    sign_in_failures: ['count>=0'],
  },
}), {
  // a signed-in VU keeps its session cookie from one iteration to the next, like a browser tab
  noCookiesReset: true,
});

const journeyPageDuration = new Trend('journey_page_duration', true);
const journeyDuration = new Trend('journey_duration', true);
const journeyFailures = new Counter('journey_failures');
const signInFailures = new Counter('sign_in_failures');
const sessionLost = new Counter('session_lost');
const sessionsStarted = new Rate('sessions_started');

const pick = (items) => items[Math.floor(Math.random() * items.length)];

// Per-VU session state (module scope is per VU in k6)
const session = {email: null, since: 0};

const ensureSession = (citizens) => {
  const citizen = citizens[exec.vu.idInTest % citizens.length];
  const stale = Date.now() - session.since > SESSION_REFRESH_MS;
  if (session.email === citizen.email && !stale) {
    return true;
  }
  clearCookies();
  const ok = signIn(citizen.email, META.trafficType);
  sessionsStarted.add(ok);
  if (!ok) {
    signInFailures.add(1);
    session.email = null;
    return false;
  }
  session.email = citizen.email;
  session.since = Date.now();
  return true;
};

export function setup() {
  const target = environment.target;
  const health = http.get(`${target}/health`, {tags: {type: 'setup', name: 'health'}, timeout: '30s'});
  if (health.status !== 200) {
    throw new Error(`${target}/health returned ${health.status}; is the environment up and the VPN connected?`);
  }
  const adminToken = login(environment, environment.idamAdminUser);
  const journeyCitizens = createCitizens(environment, adminToken, journeyPool, 'cuij');
  const dashboardCitizens = createCitizens(environment, adminToken, dashboardPool, 'cuid');
  const signInCitizens = createCitizens(environment, adminToken, signInPool, 'cuis');
  console.log(`setup: ${journeyCitizens.length} journey, ${dashboardCitizens.length} dashboard and ${signInCitizens.length} sign-in citizens`);
  return {adminToken, journeyCitizens, dashboardCitizens, signInCitizens};
}

export function publicPages() {
  clearCookies();
  const page = pick(PUBLIC_PAGES);
  getPage(`${environment.target}${page.path}`, {endpoint: page.endpoint, type: META.trafficType});
}

export function dashboard(data) {
  if (!ensureSession(data.dashboardCitizens)) {
    return;
  }
  const response = getPage(`${environment.target}/dashboard`, {endpoint: 'dashboard', type: META.trafficType});
  if (response.status === 302) {
    sessionLost.add(1);
    session.email = null;
  }
}

export function journeys(data) {
  if (!ensureSession(data.journeyCitizens)) {
    return;
  }
  const started = Date.now();
  const completed = walkJourney(META.trafficType, ms => journeyPageDuration.add(ms));
  if (completed) {
    journeyDuration.add(Date.now() - started);
  } else {
    journeyFailures.add(1);
  }
}

export function signIns(data) {
  clearCookies();
  session.email = null;
  const citizen = pick(data.signInCitizens);
  if (!signIn(citizen.email, META.trafficType)) {
    signInFailures.add(1);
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
  // Drafts the journey saved stay in civil-service (CUI has no delete-draft route); they are tied to the throwaway citizens deleted here
  deleteCitizens(environment, data.adminToken, [...data.journeyCitizens, ...data.dashboardCitizens, ...data.signInCitizens].map(citizen => citizen.email));
}

export function handleSummary(data) {
  return summaryOutputs(data, META, environment);
}
