import http from 'k6/http';
import {check} from 'k6';
import {parseHTML} from 'k6/html';
import {Trend} from 'k6/metrics';
import {environment} from '../../core/environment.js';

// Browser-style HTTP for server-rendered pages: HTML responses, form posts with the page's own _csrf token, cookies in the VU's jar.

const IDAM_WEB = 'https://idam-web-public.aat.platform.hmcts.net';

export const signInDuration = new Trend('sign_in_duration', true);

// IDAM's /o/authorize answers 406 to a bare text/html Accept, so send what a browser sends
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const tagged = (endpoint, type) => ({name: endpoint, endpoint, type});

const pathOf = (location) => String(location || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];

const absolute = (response, location) => (location.startsWith('http') ? location : `${response.url.split('/').slice(0, 3).join('/')}${location}`);

// GET a page and check the status. follow=true lets k6 follow redirects (used for the sign-in redirect chain).
export const getPage = (url, {endpoint, type, expected = [200], follow = false, finalStatus = 200} = {}) => {
  const response = http.get(url, {
    redirects: follow ? 10 : 0,
    headers: {Accept: BROWSER_ACCEPT},
    tags: tagged(endpoint, type),
    timeout: '60s',
    responseCallback: http.expectedStatuses(...expected),
  });
  check(response, {[`${endpoint} returns ${finalStatus}`]: r => r.status === finalStatus}, {endpoint, type});
  return response;
};

// The hidden inputs of the page's first form (the _csrf token and anything else the browser would send back).
export const hiddenFields = (response, formSelector = 'form') => {
  const fields = {};
  parseHTML(response.body).find(`${formSelector} input[type=hidden]`).toArray().forEach(input => {
    const name = input.attr('name');
    if (name) {
      fields[name] = input.attr('value') || '';
    }
  });
  return fields;
};

// POST a form (urlencoded) and expect a 302 to nextPath. A 200 would be the page re-rendered with validation errors.
export const submitForm = (url, page, values, {endpoint, type, nextPath, expectedStatus = 302, baseFields = null} = {}) => {
  const body = Object.assign({}, baseFields || hiddenFields(page), values);
  const response = http.post(url, body, {
    redirects: 0,
    headers: {Accept: BROWSER_ACCEPT},
    tags: tagged(endpoint, type),
    timeout: '60s',
    responseCallback: http.expectedStatuses(expectedStatus),
  });
  const checks = {[`${endpoint} returns ${expectedStatus}`]: r => r.status === expectedStatus};
  if (nextPath) {
    checks[`${endpoint} redirects to ${nextPath}`] = r => pathOf(r.headers.Location) === nextPath;
  }
  check(response, checks, {endpoint, type});
  return response;
};

export const locationPath = (response) => pathOf(response.headers.Location);

// Full browser-style sign-in through IDAM's OIDC login pages. Leaves the CUI session cookie in the VU's jar.
export const signIn = (email, type) => {
  const target = environment.target;
  const started = Date.now();

  // CUI /dashboard -> /login -> IDAM /o/authorize -> IDAM sign-in-or-create (k6 follows the redirects)
  getPage(`${target}/dashboard`, {endpoint: 'sign_in_start', type, expected: [200, 302, 307], follow: true});

  const emailPage = getPage(`${IDAM_WEB}/enter-email`, {endpoint: 'sign_in_email_page', type});
  const emailPost = submitForm(`${IDAM_WEB}/enter-email`, emailPage, {email}, {endpoint: 'sign_in_email', type, expectedStatus: 307, nextPath: '/enter-password'});
  if (emailPost.status !== 307) {
    return false;
  }

  const passwordPage = getPage(`${IDAM_WEB}/enter-password`, {endpoint: 'sign_in_password_page', type});
  const passwordFields = Object.assign(hiddenFields(passwordPage), {email, password: environment.password});
  const passwordPost = submitForm(`${IDAM_WEB}/enter-password`, passwordPage, {}, {endpoint: 'sign_in_password', type, baseFields: passwordFields});
  if (passwordPost.status !== 302) {
    return false;
  }

  // IDAM -> CUI /oauth2/callback -> /dashboard (CUI exchanges the code for a token and starts its session)
  const callback = getPage(absolute(passwordPost, passwordPost.headers.Location), {endpoint: 'sign_in_callback', type, expected: [200, 302], follow: true});
  const ok = callback.status === 200 && pathOf(callback.url) === '/dashboard';
  check(callback, {'sign_in_callback lands on the dashboard': () => ok}, {endpoint: 'sign_in_callback', type});
  signInDuration.add(Date.now() - started);
  return ok;
};

export const clearCookies = () => {
  http.cookieJar().clear(environment.target);
  http.cookieJar().clear(IDAM_WEB);
};
