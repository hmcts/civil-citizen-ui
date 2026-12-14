import express, {Response} from 'express';
import session from 'express-session';
import request from 'supertest';
import {CSRFToken} from 'modules/csrf';
import type {AppRequest} from 'models/AppRequest';
import {DASHBOARD_URL, ELIGIBILITY_CLAIMANT_AGE_URL, FIRST_CONTACT_CLAIM_REFERENCE_URL, SESSION_EXTEND_URL, TESTING_SUPPORT_URL} from 'routes/urls';

jest.mock('@hmcts/nodejs-logging', () => {
  const logger = {warn: jest.fn()};
  return {Logger: {getLogger: () => logger}};
});

function createApp() {
  const app = express();
  app.use(session({secret: 'fixture', resave: false, saveUninitialized: false, rolling: true}));
  app.get('/fixture-login', (req: AppRequest, res) => {
    req.session.user = {id: 'citizen', accessToken: 'test-access-token'} as AppRequest['session']['user'];
    res.sendStatus(204);
  });
  app.use((req: AppRequest, res, next) => {
    res.locals.user = req.session.user;
    next();
  });
  new CSRFToken().enableFor(app);
  app.post(SESSION_EXTEND_URL, (_req, res) => res.sendStatus(200));
  return app;
}

describe('CSRF protection for session renewal', () => {
  const app = createApp();
  app.use((_req, res) => res.json({csrf: res.locals.csrf}));

  it.each([DASHBOARD_URL, ELIGIBILITY_CLAIMANT_AGE_URL, FIRST_CONTACT_CLAIM_REFERENCE_URL, TESTING_SUPPORT_URL])(
    'accepts the token issued to a signed-in page at %s', async path => {
      const browser = request.agent(app);
      await browser.get('/fixture-login').expect(204);
      const page = await browser.get(path).expect(200);
      expect(page.body.csrf).toBeTruthy();
      await browser.post(SESSION_EXTEND_URL).set('CSRF-Token', page.body.csrf).expect(200);
    });

  it('issues a renewal token on a signed-in exempt POST and keeps anonymous forms session-free', async () => {
    const browser = request.agent(app);
    const anonymous = await browser.post(ELIGIBILITY_CLAIMANT_AGE_URL).expect(200);
    expect(anonymous.headers['set-cookie']).toBeUndefined();
    await browser.get('/fixture-login').expect(204);
    const form = await browser.post(ELIGIBILITY_CLAIMANT_AGE_URL).expect(200);
    await browser.post(SESSION_EXTEND_URL).set('CSRF-Token', form.body.csrf).expect(200);
  });

  it('keeps ordinary CSRF protection working before sign-in', async () => {
    const browser = request.agent(app);
    const page = await browser.get('/ordinary-protected-form').expect(200);
    expect(page.body.csrf).toBeTruthy();
    await browser.post('/ordinary-protected-form').set('CSRF-Token', page.body.csrf).expect(200);
    await browser.post('/ordinary-protected-form').expect(403);
  });

  it('forwards the CSRF configuration error when session middleware is missing', async () => {
    const server = express();
    new CSRFToken().enableFor(server);
    await request(server).post(SESSION_EXTEND_URL).expect(500, /misconfigured csrf/);
  });

  it('accepts tokens from simultaneous first page loads in the same sign-in', async () => {
    const server = createApp();
    const pending: Response[] = [];
    server.get([DASHBOARD_URL, ELIGIBILITY_CLAIMANT_AGE_URL], (_req, res) => {
      pending.push(res);
      // Both requests have loaded their own session copy before either response saves its secret.
      if (pending.length === 2) pending.forEach(page => page.json({csrf: page.locals.csrf}));
    });
    const browser = request.agent(server);
    await browser.get('/fixture-login').expect(204);
    const pages = await Promise.all([browser.get(DASHBOARD_URL), browser.get(ELIGIBILITY_CLAIMANT_AGE_URL)]);
    for (const page of pages) {
      await browser.post(SESSION_EXTEND_URL).set('CSRF-Token', page.body.csrf).expect(200);
    }
  });

  it('rejects another session’s token with one stack-free warning and leaves the original token usable', async () => {
    const browser = request.agent(app);
    await browser.get('/fixture-login').expect(204);
    const page = await browser.get(DASHBOARD_URL);
    const otherSession = request.agent(app);
    await otherSession.get('/fixture-login').expect(204);
    const otherPage = await otherSession.get(DASHBOARD_URL);
    const rejected = await browser.post(SESSION_EXTEND_URL).set('CSRF-Token', otherPage.body.csrf).expect(403);
    expect(rejected.body).toEqual({extended: false});
    expect(rejected.headers['set-cookie']).toBeUndefined();
    const warn = require('@hmcts/nodejs-logging').Logger.getLogger('csrf').warn;
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('CSRF token rejected on session renewal');
    await browser.post(SESSION_EXTEND_URL).set('CSRF-Token', page.body.csrf).expect(200);
    await browser.post('/ordinary-protected-form').expect(403);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
