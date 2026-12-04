import {environment} from '../../core/environment.js';
import {getPage, submitForm, hiddenFields} from './web.js';

const PROBE = __ENV.PROBE_JOURNEY === 'true';

// "Prepare your claim" walk of a signed-in citizen with a draft. Each step is a page the browser opens (GET) and then submits (POST).
// nextPath is where CUI must redirect after a valid submit; anything else (a 200 re-render) is a validation failure.
export const JOURNEY_STEPS = [
  {name: 'claimant_party_type', path: '/claim/claimant-party-type-selection', values: {option: 'INDIVIDUAL'}, nextPath: '/claim/claimant-individual-details'},
  {name: 'claimant_details', path: '/claim/claimant-individual-details', values: {
    title: 'Mr', firstName: 'Perf', lastName: 'Citizen', addressLine1: '1 Test Street', addressLine2: '', addressLine3: '', city: 'London', postCode: 'SW1A 1AA',
    provideCorrespondenceAddress: 'no',
  }, nextPath: '/claim/claimant-dob'},
  {name: 'claimant_dob', path: '/claim/claimant-dob', values: {day: '12', month: '3', year: '1985'}, nextPath: '/claim/claimant-phone'},
  {name: 'claimant_phone', path: '/claim/claimant-phone', values: {telephoneNumber: '07700900123'}, nextPath: '/claim/task-list'},
  {name: 'defendant_party_type', path: '/claim/defendant-party-type-selection', values: {option: 'INDIVIDUAL'}, nextPath: '/claim/defendant-individual-details'},
  {name: 'defendant_details', path: '/claim/defendant-individual-details', values: {
    title: 'Ms', firstName: 'Test', lastName: 'Defendant', addressLine1: '2 Example Road', addressLine2: '', addressLine3: '', city: 'Manchester', postCode: 'M1 1AE',
  }, nextPath: '/claim/defendant-email'},
  {name: 'defendant_email', path: '/claim/defendant-email', values: {emailAddress: 'defendant.perf@example.com'}, nextPath: '/claim/defendant-mobile'},
  {name: 'defendant_phone', path: '/claim/defendant-mobile', values: {telephoneNumber: '07700900456'}, nextPath: '/claim/task-list'},
  {name: 'claim_amount', path: '/claim/amount', values: {'claimAmountRows[0][reason]': 'Unpaid invoice', 'claimAmountRows[0][amount]': '1200', totalAmount: '1200'}, nextPath: '/claim/interest'},
];

export const startDraft = (type) => {
  const target = environment.target;
  // public eligibility page: sets the eligibilityCompleted cookie the claim task list requires
  getPage(`${target}/eligibility/eligible`, {endpoint: 'eligibility_eligible', type});
  const language = getPage(`${target}/claim/bilingual-language-preference`, {endpoint: 'claim_language_page', type});
  const posted = submitForm(`${target}/claim/bilingual-language-preference`, language, {option: 'ENGLISH'}, {endpoint: 'claim_language', type, nextPath: '/claim/task-list'});
  return posted;
};

// Runs the walk. onPage(ms) is called with the GET+POST time of each page.
export const walkJourney = (type, onPage) => {
  const target = environment.target;
  if (startDraft(type).status !== 302) {
    return false;
  }
  getPage(`${target}/claim/task-list`, {endpoint: 'claim_task_list', type});
  for (const step of JOURNEY_STEPS) {
    const started = Date.now();
    const page = getPage(`${target}${step.path}`, {endpoint: `${step.name}_page`, type});
    if (page.status !== 200) {
      return false;
    }
    const posted = submitForm(`${target}${step.path}`, page, step.values, {endpoint: `${step.name}_post`, type, nextPath: step.nextPath});
    if (PROBE) {
      console.log(`${step.name}: ${posted.status} -> ${posted.headers.Location || '(re-render)'}`);
    }
    if (posted.status !== 302) {
      return false;
    }
    onPage(Date.now() - started);
  }
  return true;
};

export const journeyEndpoints = () => ['eligibility_eligible', 'claim_language_page', 'claim_language', 'claim_task_list']
  .concat(...JOURNEY_STEPS.map(step => [`${step.name}_page`, `${step.name}_post`]));

export {hiddenFields};
