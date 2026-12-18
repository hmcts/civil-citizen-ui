import config from 'config';
import {NextFunction, Response} from 'express';
import nock from 'nock';
import request from 'supertest';
import {app} from '../../../main/app';
import {DASHBOARD_URL, SESSION_EXTEND_URL, SESSION_TIMEOUT_URL} from 'routes/urls';
import {t} from 'i18next';
import sessionTimeoutController from '../../../main/routes/sessionTimeoutController';
import {AppRequest} from 'models/AppRequest';

jest.mock('../../../main/modules/oidc');
jest.mock('../../../main/modules/draft-store');

describe('Session timeout', () => {
  const citizenRoleToken: string = config.get('citizenRoleToken');
  const idamUrl: string = config.get('idamUrl');

  beforeAll(() => {
    nock(idamUrl)
      .post('/o/token')
      .reply(200, {id_token: citizenRoleToken});
  });

  describe('GET /session-timeout', () => {
    it('should display the session timeout page without the timeout warning', async () => {
      const res = await request(app).get(SESSION_TIMEOUT_URL);
      expect(res.status).toBe(200);
      expect(res.text).toContain(t('PAGES.SESSION_TIMEOUT.TITLE'));
      expect(res.text).toContain(t('PAGES.SESSION_TIMEOUT.DESCRIPTION'));
      expect(res.text).not.toContain('data-module="govuk-timeout-warning"');
    });

    it('renders the timeout page when there is no session', () => {
      const req = {method: 'GET', url: SESSION_TIMEOUT_URL} as unknown as AppRequest;
      const render = jest.fn();
      const res = {
        locals: {user: {id: 'user-id'}, sessionTimeout: {}},
        render,
      };

      (sessionTimeoutController as unknown as {handle: (request: AppRequest, response: Response, next: NextFunction) => void})
        .handle(req, res as unknown as Response, jest.fn() as NextFunction);

      expect(res.locals.user).toBeUndefined();
      expect(res.locals.sessionTimeout).toBeUndefined();
      expect(render).toHaveBeenCalledWith('features/public/session-timeout', {
        pageTitle: 'PAGES.SESSION_TIMEOUT.PAGE_TITLE',
      });
    });
  });

  describe('GET /session/extend', () => {
    it('should return 401 when there is no authenticated session', async () => {
      const res = await request(app).post(SESSION_EXTEND_URL);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({extended: false});
    });

    it('should extend an authenticated session and touch it', () => {
      const touch = jest.fn();
      const save = jest.fn((callback: (error?: Error) => void) => callback());
      const expiresAt = Date.now() + 5400000;
      const req = {
        session: {
          user: {id: 'user-id'},
          touch,
          save,
          cookie: {
            expires: new Date(expiresAt),
            maxAge: 5400000,
          },
        },
        method: 'POST',
        url: SESSION_EXTEND_URL,
      } as unknown as AppRequest;
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      };

      (sessionTimeoutController as unknown as {handle: (request: AppRequest, response: Response, next: NextFunction) => void})
        .handle(req, res as unknown as Response, jest.fn() as NextFunction);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({extended: true, expiresAt});
      expect(req.session.sessionExtendedAt).toEqual(expect.any(Number));
      expect(touch).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('returns 401 when persisting the renewal fails', () => {
      const req = {method: 'POST', url: SESSION_EXTEND_URL, session: {user: {id: 'user-id'}, touch: jest.fn(), save: (callback: (error: Error) => void) => callback(new Error('store unavailable')), cookie: {maxAge: 1000}}} as unknown as AppRequest;
      const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
      (sessionTimeoutController as unknown as {handle: (request: AppRequest, response: Response, next: NextFunction) => unknown}).handle(req, res as unknown as Response, jest.fn());
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({extended: false});
    });

    it('uses maxAge when the session cookie has no expiry date', () => {
      const req = {method: 'POST', url: SESSION_EXTEND_URL, session: {user: {id: 'user-id'}, touch: jest.fn(), save: (callback: () => void) => callback(), cookie: {maxAge: 1000}}} as unknown as AppRequest;
      const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
      (sessionTimeoutController as unknown as {handle: (request: AppRequest, response: Response, next: NextFunction) => unknown}).handle(req, res as unknown as Response, jest.fn());
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({extended: true, expiresAt: expect.any(Number)}));
    });
  });

  describe('GET /session-timeout', () => {
    const citizenRole: string = config.get('services.idam.citizenRole');
    type Handler = {handle: (request: AppRequest, response: Response, next: NextFunction) => unknown};
    const activeSessionRequest = (accepted: string | false, roles: string[] = [citizenRole]) => ({
      method: 'GET',
      url: SESSION_TIMEOUT_URL,
      query: {loggedOut: '0'},
      accepts: jest.fn().mockReturnValue(accepted),
      session: {user: {id: 'user-id', roles}},
    } as unknown as AppRequest);
    const activeSessionResponse = () => ({
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      redirect: jest.fn(),
      render: jest.fn(),
      clearCookie: jest.fn(),
    });

    it('returns 200 with the session status when the timeout script checks an active session', () => {
      const req = activeSessionRequest('json');
      const res = activeSessionResponse();

      (sessionTimeoutController as unknown as Handler).handle(req, res as unknown as Response, jest.fn());

      expect(req.accepts).toHaveBeenCalledWith(['html', 'json']);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({expired: false, expiresAt: expect.any(Number)});
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('redirects a signed-in citizen loading the page to the dashboard instead of showing JSON', () => {
      const req = activeSessionRequest('html');
      const res = activeSessionResponse();

      (sessionTimeoutController as unknown as Handler).handle(req, res as unknown as Response, jest.fn());

      expect(res.redirect).toHaveBeenCalledWith(DASHBOARD_URL);
      expect(res.json).not.toHaveBeenCalled();
      expect(res.clearCookie).not.toHaveBeenCalled();
      expect(res.render).not.toHaveBeenCalled();
    });

    it('redirects to the dashboard when the request has no acceptable type', () => {
      const req = activeSessionRequest(false);
      const res = activeSessionResponse();

      (sessionTimeoutController as unknown as Handler).handle(req, res as unknown as Response, jest.fn());

      expect(res.redirect).toHaveBeenCalledWith(DASHBOARD_URL);
    });

    it('keeps the previous 409 response for a non-citizen page load to avoid a redirect loop', () => {
      const req = activeSessionRequest('html', ['caseworker']);
      const res = activeSessionResponse();

      (sessionTimeoutController as unknown as Handler).handle(req, res as unknown as Response, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({expired: false, expiresAt: expect.any(Number)});
    });

    it('renders the timeout page and clears cookies when loggedOut=1 even with an active session', () => {
      const destroy = jest.fn((callback: () => void) => callback());
      const req = {
        method: 'GET',
        url: `${SESSION_TIMEOUT_URL}?loggedOut=1`,
        query: {loggedOut: '1'},
        accepts: jest.fn().mockReturnValue('json'),
        session: {user: {id: 'user-id', roles: [citizenRole]}, destroy},
      } as unknown as AppRequest;
      const res = {...activeSessionResponse(), locals: {}};

      (sessionTimeoutController as unknown as Handler).handle(req, res as unknown as Response, jest.fn());

      expect(res.json).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.clearCookie).toHaveBeenCalledWith('citizen-ui-session', {path: '/'});
      expect(res.clearCookie).toHaveBeenCalledWith('citizen-ui-session.sig', {path: '/'});
      expect(destroy).toHaveBeenCalledTimes(1);
      expect(res.render).toHaveBeenCalledWith('features/public/session-timeout', {
        pageTitle: 'PAGES.SESSION_TIMEOUT.PAGE_TITLE',
      });
    });
  });
});
