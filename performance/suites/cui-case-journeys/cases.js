import {check} from 'k6';
import {environment} from '../../core/environment.js';
import {getPage, submitForm, hiddenFields, locationPath} from '../cui-journeys/web.js';
import {parseHTML} from 'k6/html';

const PROBE = __ENV.PROBE_JOURNEY === 'true';

export const CLAIMANT_PAGES = [
  {endpoint: 'claimant_case_dashboard', path: (id) => `/dashboard/${id}/claimantNewDesign`},
  {endpoint: 'claimant_view_defendant', path: (id) => `/dashboard/${id}/information-defendant`},
];

export const DEFENDANT_PAGES = [
  {endpoint: 'defendant_case_dashboard', path: (id) => `/dashboard/${id}/defendant`},
  {endpoint: 'defendant_view_claimant', path: (id) => `/dashboard/${id}/information-claimant`},
];

// Everything the browser would send back for the page's main form: hidden fields, filled text boxes, selected radios and options.
const prefilledFields = (response) => {
  const fields = hiddenFields(response);
  const form = parseHTML(response.body);
  const seen = {};
  form.find('main form input[type=text], main form input[type=tel], main form input[type=email], main form input:not([type])').toArray().forEach(input => {
    // the correspondence address inputs repeat the main address names and are empty: the first (main) one wins
    const name = input.attr('name');
    if (name && !seen[name]) {
      seen[name] = true;
      fields[name] = input.attr('value') || '';
    }
  });
  form.find('main form input[type=radio][checked]').toArray().forEach(input => {
    fields[input.attr('name')] = input.attr('value');
  });
  form.find('main form select').toArray().forEach(select => {
    const selected = select.find('option[selected]');
    fields[select.attr('name')] = selected.size() ? selected.attr('value') : '';
  });
  return fields;
};

// The defendant's response up to, but not including, the submit: the pages are saved to the draft response only, so the case stays reusable.
export const RESPONSE_STEPS = (id) => [
  {name: 'response_your_details', path: `/case/${id}/response/your-details`, prefilled: true, values: {postToThisAddress: 'no'}, nextPaths: [`/case/${id}/response/your-dob`, `/case/${id}/response/your-phone`, `/case/${id}/response/task-list`]},
  {name: 'response_your_dob', path: `/case/${id}/response/your-dob`, values: {day: '12', month: '3', year: '1985'}, nextPaths: [`/case/${id}/response/your-phone`, `/case/${id}/response/task-list`]},
  {name: 'response_type', path: `/case/${id}/response/response-type`, values: {responseType: 'FULL_DEFENCE'}, nextPaths: [`/case/${id}/response/reject-all-of-claim`]},
  {name: 'response_reject_all', path: `/case/${id}/response/reject-all-of-claim`, values: {option: 'dispute'}, nextPaths: [`/case/${id}/response/task-list`]},
  {name: 'response_your_defence', path: `/case/${id}/response/your-defence`, values: {text: 'I do not owe this money.'}, nextPaths: [`/case/${id}/response/timeline`]},
];

export const responseEndpoints = () => ['response_task_list'].concat(...RESPONSE_STEPS('0').map(step => [`${step.name}_page`, `${step.name}_post`]));

export const walkResponse = (type, caseId, onPage) => {
  const target = environment.target;
  if (getPage(`${target}/case/${caseId}/response/task-list`, {endpoint: 'response_task_list', type}).status !== 200) {
    return false;
  }
  for (const step of RESPONSE_STEPS(caseId)) {
    const started = Date.now();
    const page = getPage(`${target}${step.path}`, {endpoint: `${step.name}_page`, type});
    if (page.status !== 200) {
      return false;
    }
    const posted = submitForm(`${target}${step.path}`, page, step.values || {}, {endpoint: `${step.name}_post`, type, baseFields: step.prefilled ? prefilledFields(page) : null});
    const next = locationPath(posted);
    if (PROBE) {
      console.log(`${step.name}: ${posted.status} -> ${next || '(re-render)'}`);
    }
    check(posted, {[`${step.name}_post redirects to the next page`]: () => step.nextPaths.includes(next)}, {endpoint: `${step.name}_post`, type});
    if (posted.status !== 302 || !step.nextPaths.includes(next)) {
      return false;
    }
    onPage(Date.now() - started);
  }
  return true;
};
