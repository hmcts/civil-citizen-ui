import express, {NextFunction, Request, Response} from 'express';
import session, {MemoryStore, SessionData} from 'express-session';
import request from 'supertest';
import {saveSession, SESSION_SAVE_FAILED_MESSAGE} from 'common/utils/sessionUtils';

jest.mock('@hmcts/nodejs-logging', () => {
  const logger = {error: jest.fn()};
  return {Logger: {getLogger: () => logger}};
});

const logError = require('@hmcts/nodejs-logging').Logger.getLogger().error as jest.Mock;

const requestWithSave = (save: (callback: (error?: Error) => void) => void): Request =>
  ({session: {save}}) as unknown as Request;

describe('saveSession', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should resolve once the session is saved', async () => {
    await expect(saveSession(requestWithSave(callback => callback()))).resolves.toBeUndefined();
    expect(logError).not.toHaveBeenCalled();
  });

  it('should reject and log without exposing session data', async () => {
    const redisError = Object.assign(new Error('401 OOM secret-access-token'), {
      name: 'ReplyError', code: 'OOM', command: {name: 'set', args: ['secret-access-token']},
    });

    const error = await saveSession(requestWithSave(callback => callback(redisError))).catch(caught => caught);

    expect(error).toEqual(new Error(SESSION_SAVE_FAILED_MESSAGE));
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secret-access-token');
    expect(logError).toHaveBeenCalledWith('Session save failed (name=ReplyError, code=OOM)');
  });

  it('should reject and log without exposing session data when the save throws', async () => {
    const serialisationError = Object.assign(new TypeError('401 cannot serialise secret-access-token'), {code: 'ERR_SERIALISE'});

    const error = await saveSession(requestWithSave(() => {
      throw serialisationError;
    })).catch(caught => caught);

    expect(error).toEqual(new Error(SESSION_SAVE_FAILED_MESSAGE));
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secret-access-token');
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith('Session save failed (name=TypeError, code=ERR_SERIALISE)');
  });

  describe('with a real session', () => {
    class ControllableStore extends MemoryStore {
      failing = false;

      set(sid: string, data: SessionData, callback?: (error?: Error) => void): void {
        setTimeout(() => this.failing
          ? callback?.(new Error('redis write failed'))
          : super.set(sid, data, callback), 50);
      }
    }

    const createApp = (store: ControllableStore) => {
      const app = express();
      app.use(session({store, secret: 'test', resave: false, saveUninitialized: false, rolling: true}));
      app.post('/form', async (req, res, next) => {
        try {
          Object.assign(req.session, {answer: req.query.answer});
          await saveSession(req);
          res.redirect('/next');
        } catch (error) {
          next(error);
        }
      });
      app.get('/next', (req, res) => {
        res.send((req.session as unknown as {answer: string}).answer);
      });
      app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
        res.status(500).send(error.message);
      });
      return app;
    };

    it('should have the saved data on the next page', async () => {
      const agent = request.agent(createApp(new ControllableStore()));

      await agent.post('/form?answer=first').expect(302).expect('Location', '/next');

      await agent.get('/next').expect(200, 'first');
    });

    it('should reject with the fixed message when the session cannot be serialised', async () => {
      const app = express();
      app.use(session({store: new MemoryStore(), secret: 'test', resave: false, saveUninitialized: false}));
      app.post('/form', async (req, res) => {
        const sessionData = req.session as unknown as {answer?: unknown};
        sessionData.answer = {toJSON: () => {
          throw new Error('secret-access-token');
        }};
        const error = await saveSession(req).catch(caught => caught);
        delete sessionData.answer;
        res.send(error.message);
      });

      await request(app).post('/form').expect(200, SESSION_SAVE_FAILED_MESSAGE);

      expect(logError).toHaveBeenCalledWith('Session save failed (name=Error, code=none)');
    });

    it('should show the error instead of redirecting and keep the previous data when the save fails', async () => {
      const store = new ControllableStore();
      const agent = request.agent(createApp(store));
      await agent.post('/form?answer=first').expect(302);
      store.failing = true;

      const response = await agent.post('/form?answer=second').expect(500, SESSION_SAVE_FAILED_MESSAGE);

      expect(response.headers.location).toBeUndefined();
      await agent.get('/next').expect(200, 'first');
    });
  });
});
