import config from 'config';
import express, {NextFunction, Response} from 'express';
import session from 'express-session';
import Redis from 'ioredis';
import {createSessionStore} from 'modules/sessionStore';
import nock from 'nock';
import request from 'supertest';
import {app} from '../../../main/app';
import {SESSION_EXTEND_URL, SESSION_TIMEOUT_URL} from 'routes/urls';
import {t} from 'i18next';
import sessionTimeoutController, {checkSessionStatus} from '../../../main/routes/sessionTimeoutController';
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
    it('skips the Redis lookup when the request has no session', async () => {
      const client = new Redis();
      const store = createSessionStore(client);
      const remainingMs = jest.spyOn(store, 'remainingMs');
      const server = express();
      server.get(SESSION_TIMEOUT_URL, checkSessionStatus(store));
      await request(server).get(SESSION_TIMEOUT_URL).set('Accept', 'application/json').expect(200, {expired: true});
      expect(remainingMs).not.toHaveBeenCalled();
      client.disconnect();
    });

    it('reports expiry without clearing cookies or rendering a page on a background request', async () => {
      const res = await request(app).get(SESSION_TIMEOUT_URL).set('Accept', 'application/json')
        .set('Cookie', 'citizen-ui-session=expired; caseReference=123; lang=cy').expect(200);
      expect(res.body).toEqual({expired: true});
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers['cache-control']).toContain('no-store');
    });

    it('reads the remaining Redis lifetime without rolling the cookie or touching the session', async () => {
      const client = new Redis();
      const store = createSessionStore(client);
      const server = express();
      server.use(session({secret: 'fixture', store, resave: false, saveUninitialized: false,
        rolling: true, cookie: {maxAge: 5400000}}));
      server.get('/login', (req: AppRequest, res) => {
        req.session.user = {id: 'citizen'} as AppRequest['session']['user'];
        res.send(req.sessionID);
      });
      server.get(SESSION_TIMEOUT_URL, checkSessionStatus(store));
      const browser = request.agent(server);
      const login = await browser.get('/login');
      // Simulate a key whose remaining lifetime differs from its serialized cookie.
      await client.pexpire(store.prefix + login.text, 29000);
      const touch = jest.spyOn(store, 'touch');
      const save = jest.spyOn(store, 'set');
      const probe = () => browser.get(SESSION_TIMEOUT_URL).set('Accept', 'application/json');
      const live = await probe().expect(409);
      expect(live.body.expired).toBe(false);
      expect(live.body.remainingMs).toBeGreaterThan(0);
      expect(live.body.remainingMs).toBeLessThanOrEqual(29000);
      expect(live.headers['set-cookie']).toBeUndefined();

      jest.spyOn(store, 'remainingMs').mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(-2);
      const unavailable = await probe().expect(503);
      expect(unavailable.headers['set-cookie']).toBeUndefined();
      const expired = await probe().expect(200);
      expect(expired.body).toEqual({expired: true});
      expect(expired.headers['set-cookie']).toBeUndefined();
      expect(touch).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      client.disconnect();
    });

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
    it('returns 409 when the session is still active', () => {
      const req = {
        method: 'GET',
        url: SESSION_TIMEOUT_URL,
        query: {loggedOut: '0'},
        session: {user: {id: 'user-id'}},
      } as unknown as AppRequest;
      const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};

      (sessionTimeoutController as unknown as {handle: (request: AppRequest, response: Response, next: NextFunction) => unknown})
        .handle(req, res as unknown as Response, jest.fn());

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({expired: false, expiresAt: expect.any(Number)});
    });
  });
});
