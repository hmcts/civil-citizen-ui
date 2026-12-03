import express, {Request, Response} from 'express';
import {JSDOM} from 'jsdom';
import {CSRFToken} from 'modules/csrf';
import {
  BREATHING_SPACE_INFO_URL, DASHBOARD_URL, ELIGIBILITY_CLAIMANT_AGE_URL,
  FIRST_CONTACT_CLAIM_REFERENCE_URL, SESSION_EXTEND_URL, TESTING_SUPPORT_URL,
} from 'routes/urls';
import {formControlForm, formControlTranslate} from '../../../utils/renderFormControls';
import {renderProductionPage} from '../../../utils/renderProductionPage';

const app = express();
new CSRFToken().enableFor(app);

// Passing the session explicitly lets tests simulate two requests that loaded
// separate copies of the same session.
function applyCsrf(method: string, path: string, session: {user?: object; csrfSecret?: string} | undefined, token?: string, sessionID = 'session-1') {
  const req = {method, path, url: path, session, sessionID, headers: {'csrf-token': token}};
  const res = {locals: {user: session?.user, csrf: undefined as string | undefined}};
  return new Promise<typeof res.locals>((resolve, reject) => {
    app.router(req as unknown as Request, res as unknown as Response, (err?: unknown) => err ? reject(err) : resolve(res.locals));
  });
}

describe('session renewal CSRF token', () => {
  it.each([
    [ELIGIBILITY_CLAIMANT_AGE_URL, 'features/public/eligibility/over-18.njk'],
    [FIRST_CONTACT_CLAIM_REFERENCE_URL, 'features/public/firstContact/claim-reference.njk'],
    [TESTING_SUPPORT_URL, 'features/claim/create-draft.njk'],
    [DASHBOARD_URL, 'features/dashboard/dashboard.njk'],
    [BREATHING_SPACE_INFO_URL.replace(':id', '123'), 'features/dashboard/breathing-space-info.njk'],
  ])('accepts the token rendered by the signed-in page at %s', async (path, view) => {
    const session = {user: {id: 'citizen', accessToken: 'test-access-token'}};
    const locals = await applyCsrf('GET', path, session);
    const html = renderProductionPage(view, {...locals, sessionTimeout: {expiresAt: Date.now() + 60000}, form: formControlForm()});
    const dialog = JSDOM.fragment(html).querySelector('[data-module="govuk-timeout-warning"]');
    const token = dialog?.getAttribute('data-csrf-token');
    expect(token).toBeTruthy();
    await expect(applyCsrf('POST', SESSION_EXTEND_URL, session, token)).resolves.toBeDefined();
  });

  it.each(['en', 'cy'])('renders translated recovery instructions and a dashboard link in %s', language => {
    const t = formControlTranslate(language);
    const html = renderProductionPage('features/dashboard/dashboard.njk', {user: {id: 'citizen'}, sessionTimeout: {}}, language);
    const panel = JSDOM.fragment(html).querySelector('.js-renewal-error');
    expect(panel?.hasAttribute('hidden')).toBe(true);
    expect(panel?.querySelector('[role="alert"]')?.textContent).toBe(t('COMMON.TECHNICAL_PROBLEMS'));
    const link = panel?.querySelector('a');
    expect(link?.getAttribute('href')).toBe(DASHBOARD_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.textContent.trim()).toBe(t('PAGES.QM.CONFIRMATION_PAGE.GO_TO_DASHBOARD') + ' ' + t('COMMON.OPENS_IN_NEW_TAB'));
  });

  it('issues a renewal token when a signed-in exempt form is rendered after a POST', async () => {
    const session = {user: {id: 'citizen'}};
    const {csrf} = await applyCsrf('POST', ELIGIBILITY_CLAIMANT_AGE_URL, session);
    await expect(applyCsrf('POST', SESSION_EXTEND_URL, session, csrf)).resolves.toBeDefined();
  });

  it('accepts tokens from both pages and rejects a token used in a different session', async () => {
    const user = {id: 'citizen', accessToken: 'test-access-token'};
    const session = {user};
    const originalPage = await applyCsrf('GET', DASHBOARD_URL, session);
    const secondTab = await applyCsrf('GET', FIRST_CONTACT_CLAIM_REFERENCE_URL, session);
    for (const token of [secondTab.csrf, originalPage.csrf]) {
      await expect(applyCsrf('POST', SESSION_EXTEND_URL, session, token)).resolves.toBeDefined();
    }
    await expect(applyCsrf('POST', SESSION_EXTEND_URL, {user}, originalPage.csrf, 'session-2'))
      .rejects.toMatchObject({status: 403, code: 'EBADCSRFTOKEN'});
  });

  it('accepts both tokens regardless of which independently loaded session copy is saved last', async () => {
    const stored = {user: {id: 'citizen', accessToken: 'test-access-token'}};
    const dashboard = structuredClone(stored);
    const eligibility = structuredClone(stored);
    const pages = await Promise.all([
      applyCsrf('GET', DASHBOARD_URL, dashboard),
      applyCsrf('GET', ELIGIBILITY_CLAIMANT_AGE_URL, eligibility),
    ]);
    for (const lastSaved of [dashboard, eligibility]) {
      for (const {csrf} of pages) {
        await expect(applyCsrf('POST', SESSION_EXTEND_URL, structuredClone(lastSaved), csrf)).resolves.toBeDefined();
      }
    }
  });

  it('preserves the secret for forms rendered before the change', async () => {
    const session = {user: {accessToken: 'test-access-token'}, csrfSecret: 'existing-session-secret'};
    const {csrf} = await applyCsrf('GET', DASHBOARD_URL, session);
    expect(session.csrfSecret).toBe('existing-session-secret');
    await expect(applyCsrf('POST', SESSION_EXTEND_URL, session, csrf)).resolves.toBeDefined();
  });

  it('keeps anonymous public forms session-free and requires a token on protected POSTs', async () => {
    const session = {};
    await expect(applyCsrf('POST', FIRST_CONTACT_CLAIM_REFERENCE_URL, session)).resolves.toHaveProperty('csrf', undefined);
    expect(session).not.toHaveProperty('csrfSecret');
    for (const path of [SESSION_EXTEND_URL, '/claim/check-answers']) {
      await expect(applyCsrf('POST', path, {user: {id: 'citizen'}})).rejects.toMatchObject({status: 403, code: 'EBADCSRFTOKEN'});
    }
  });

  it('leaves anonymous token validation and missing-session errors to the CSRF middleware', async () => {
    const anonymous = {};
    const {csrf} = await applyCsrf('GET', DASHBOARD_URL, anonymous);
    expect(csrf).toBeTruthy();
    await expect(applyCsrf('POST', '/claim/check-answers', anonymous, csrf)).resolves.toBeDefined();
    await expect(applyCsrf('POST', SESSION_EXTEND_URL, undefined, csrf)).rejects.toThrow('misconfigured csrf');
  });
});
