import http from 'k6/http';
import {check} from 'k6';
import {Counter} from 'k6/metrics';
import {environment} from '../../core/environment.js';
import {getPage, submitForm, hiddenFields} from '../cui-journeys/web.js';

// Same browser-style sign-in as cui-journeys/web.js signIn, with one difference: the final redirect to /dashboard may answer 500.
// On a preview whose Elasticsearch has no civil_cases index, the dashboard's "my claims" search fails for any citizen who has a claim,
// but the session is already started by then, and the case pages work. Those 500s are counted in dashboard_home_500 and reported, not hidden.
const IDAM_WEB = 'https://idam-web-public.aat.platform.hmcts.net';
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
export const dashboardHome500 = new Counter('dashboard_home_500');

const pathOf = (location) => String(location || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];

export const signInTolerant = (email, type) => {
  getPage(`${environment.target}/dashboard`, {endpoint: 'sign_in_start', type, expected: [200, 302, 307], follow: true});
  const emailPage = getPage(`${IDAM_WEB}/enter-email`, {endpoint: 'sign_in_email_page', type});
  const emailPost = submitForm(`${IDAM_WEB}/enter-email`, emailPage, {email}, {endpoint: 'sign_in_email', type, expectedStatus: 307, nextPath: '/enter-password'});
  if (emailPost.status !== 307) {
    return false;
  }
  const passwordPage = getPage(`${IDAM_WEB}/enter-password`, {endpoint: 'sign_in_password_page', type});
  const fields = Object.assign(hiddenFields(passwordPage), {email, password: environment.password});
  const passwordPost = submitForm(`${IDAM_WEB}/enter-password`, passwordPage, {}, {endpoint: 'sign_in_password', type, baseFields: fields});
  if (passwordPost.status !== 302) {
    return false;
  }
  const location = passwordPost.headers.Location;
  const callback = http.get(location.startsWith('http') ? location : `${IDAM_WEB}${location}`, {
    redirects: 10, headers: {Accept: BROWSER_ACCEPT}, tags: {name: 'sign_in_callback', endpoint: 'sign_in_callback', type}, timeout: '60s',
    responseCallback: http.expectedStatuses(200, 302, 500),
  });
  const landed = pathOf(callback.url) === '/dashboard' && (callback.status === 200 || callback.status === 500);
  check(callback, {'sign_in_callback lands on /dashboard': () => landed}, {endpoint: 'sign_in_callback', type});
  if (callback.status === 500) {
    dashboardHome500.add(1);
  }
  return landed;
};
