import http from 'k6/http';
import {check} from 'k6';
import {environment} from '../../core/environment.js';
import {getPage, submitForm, locationPath} from '../cui-journeys/web.js';
import {walkJourney} from '../cui-journeys/journey.js';

const PROBE = __ENV.PROBE_JOURNEY === 'true';
// POSTing the claim fee page creates a (never paid) GOV.UK Pay payment, so it is off unless asked for
const FOLLOW_TO_PAYMENT = __ENV.PAYMENT_REDIRECT === 'true';

// The rest of "Prepare your claim" after /claim/amount -> /claim/interest, from claim/*Controller.ts. Each step is a GET then a valid POST.
export const CLAIM_STEPS = [
  {name: 'claim_interest', path: '/claim/interest', values: {option: 'no'}, nextPath: '/claim/help-with-fees'},
  {name: 'claim_help_with_fees', path: '/claim/help-with-fees', values: {option: 'no'}, nextPath: '/claim/total'},
  {name: 'claim_total', path: '/claim/total', values: {}, nextPath: '/claim/task-list'},
  {name: 'claim_reason', path: '/claim/reason', values: {text: 'The invoice for the work was never paid.'}, nextPath: '/claim/timeline'},
  {name: 'claim_timeline', path: '/claim/timeline', values: {
    'rows[0][day]': '1', 'rows[0][month]': '6', 'rows[0][year]': '2025', 'rows[0][description]': 'Work agreed and started',
    'rows[1][day]': '', 'rows[1][month]': '', 'rows[1][year]': '', 'rows[1][description]': '',
  }, nextPath: '/claim/evidence'},
  {name: 'claim_evidence', path: '/claim/evidence', values: {'evidenceItem[0][type]': 'Receipts', 'evidenceItem[0][description]': 'Receipt for the materials'}, nextPath: '/claim/task-list'},
  {name: 'claim_resolving_dispute', path: '/claim/resolving-this-dispute', values: {}, nextPath: '/claim/task-list'},
  {name: 'claim_completing_claim', path: '/claim/completing-claim', values: {}, nextPath: '/claim/task-list'},
];

export const claimEndpoints = () => []
  .concat(...CLAIM_STEPS.map(step => [`${step.name}_page`, `${step.name}_post`]))
  .concat(['claim_check_answers_page', 'claim_check_answers_post', 'claim_confirmation', 'claim_fee_page', 'claim_fee_post']);

const probe = (label, response) => {
  if (PROBE) {
    console.log(`${label}: ${response.status} ${response.headers.Location || ''}`);
  }
};

// Walks the whole claim for a signed-in citizen and stops at the fee page (or GOV.UK Pay). onPage(ms) gets the GET+POST time of every page.
export const submitClaim = (type, onPage) => {
  const target = environment.target;
  if (!walkJourney(type, onPage)) {
    return false;
  }
  for (const step of CLAIM_STEPS) {
    const started = Date.now();
    const page = getPage(`${target}${step.path}`, {endpoint: `${step.name}_page`, type});
    if (page.status !== 200) {
      return false;
    }
    const posted = submitForm(`${target}${step.path}`, page, step.values, {endpoint: `${step.name}_post`, type, nextPath: step.nextPath});
    probe(step.name, posted);
    if (posted.status !== 302) {
      return false;
    }
    onPage(Date.now() - started);
  }

  // Check your answers: the first visit can bounce to the equality questions (PCQ) once, then the page loads
  const started = Date.now();
  // 302 to the equality questions (PCQ) is expected on the first visit, so it is not counted as a failed page
  let answers = http.get(`${target}/claim/check-and-send`, {
    redirects: 0, headers: {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'}, timeout: '60s',
    tags: {name: 'claim_check_answers_page', endpoint: 'claim_check_answers_page', type}, responseCallback: http.expectedStatuses(200, 302),
  });
  check(answers, {'claim_check_answers_page returns 200 or the PCQ redirect': r => r.status === 200 || r.status === 302}, {endpoint: 'claim_check_answers_page', type});
  if (answers.status === 302) {
    answers = getPage(`${target}/claim/check-and-send`, {endpoint: 'claim_check_answers_page', type});
  }
  if (answers.status !== 200) {
    return false;
  }
  const submitted = submitForm(`${target}/claim/check-and-send`, answers, {signed: 'true', acceptNoChangesAllowed: 'true'}, {endpoint: 'claim_check_answers_post', type});
  probe('claim_check_answers_post', submitted);
  const claimId = (locationPath(submitted).match(/^\/claim\/(\d+)\/confirmation$/) || [])[1];
  check(submitted, {'claim_check_answers_post redirects to the claim confirmation': () => !!claimId}, {endpoint: 'claim_check_answers_post', type});
  if (submitted.status !== 302 || !claimId) {
    return false;
  }
  onPage(Date.now() - started);

  const confirmation = getPage(`${target}/claim/${claimId}/confirmation`, {endpoint: 'claim_confirmation', type});
  const fee = getPage(`${target}/claim/${claimId}/fee`, {endpoint: 'claim_fee_page', type});
  if (confirmation.status !== 200 || fee.status !== 200) {
    return false;
  }
  if (FOLLOW_TO_PAYMENT) {
    const toPayment = submitForm(`${target}/claim/${claimId}/fee`, fee, {}, {endpoint: 'claim_fee_post', type});
    probe('claim_fee_post', toPayment);
    const location = String(toPayment.headers.Location || '');
    check(toPayment, {'claim_fee_post redirects to GOV.UK Pay': () => /payments?\.service\.gov\.uk/.test(location)}, {endpoint: 'claim_fee_post', type});
    return toPayment.status === 302;
  }
  return true;
};
