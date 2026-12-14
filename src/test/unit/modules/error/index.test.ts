import {ErrorHandler} from '../../../../main/modules/error';
import {HTTPError} from '../../../../main/HttpError';
import {CallbackError} from '../../../../main/app/client/common/error/callbackError';
import {AxiosError, AxiosHeaders} from 'axios';
import config from 'config';
import {markAppInsightsExceptionTracked} from 'modules/appinsights/trackedException';

jest.mock('@hmcts/nodejs-logging', () => ({
  Logger: (() => {
    const logger = {error: jest.fn(), warn: jest.fn()};
    return {
      getLogger: () => logger,
    };
  })(),
}));

jest.mock('applicationinsights', () => ({
  defaultClient: {
    trackTrace: jest.fn(),
    trackException: jest.fn(),
    flush: jest.fn().mockResolvedValue(undefined),
  },
}));

describe('ErrorHandler', () => {
  const getTrackExceptionMock = () => require('applicationinsights').defaultClient.trackException as jest.Mock;
  const getFlushMock = () => require('applicationinsights').defaultClient.flush as jest.Mock;
  const getErrorLoggerMock = () => require('@hmcts/nodejs-logging').Logger.getLogger('errorHandler').error as jest.Mock;
  const appUse = jest.fn();
  const app = {
    use: appUse,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    const appInsights = require('applicationinsights');
    appInsights.defaultClient = {trackTrace: jest.fn(), trackException: jest.fn(), flush: jest.fn().mockResolvedValue(undefined)};
    new ErrorHandler().enableFor(app as any);
  });

  it('tracks handled route errors with App Insights', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new Error('Unexpected failure');
    const req = {originalUrl: '/case/123/response', method: 'GET'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).toHaveBeenCalledWith({
      exception: err,
      properties: {
        url: '/case/123/response',
        method: 'GET',
        status: '500',
      },
    });
    expect(getFlushMock()).toHaveBeenCalledWith();
    expect(getErrorLoggerMock()).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.render).toHaveBeenCalledWith('error', {error: res.locals.error});
  });

  it('returns a JSON 403 and logs one stack-free warning for a rejected renewal token', () => {
    const error = Object.assign(new Error('invalid csrf token'), {status: 403, code: 'EBADCSRFTOKEN'});
    const logger = require('@hmcts/nodejs-logging').Logger.getLogger('errorHandler');
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
    appUse.mock.calls[1][0](error, {path: '/session/extend', method: 'POST'}, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({extended: false});
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith('CSRF token rejected on session renewal');
    expect(logger.error).not.toHaveBeenCalled();
    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
  });

  it.each([
    ['/claim/check-answers', 'EBADCSRFTOKEN'],
    ['/session/extend', 'OTHER_FORBIDDEN'],
  ])('preserves normal error handling for %s with code %s', (path, code) => {
    const error = Object.assign(new Error('Forbidden'), {status: 403, code});
    const res = {locals: {}, status: jest.fn().mockReturnThis(), render: jest.fn()};
    appUse.mock.calls[1][0](error, {path, method: 'POST'}, res, jest.fn());
    expect(getErrorLoggerMock()).toHaveBeenCalledWith(error.stack);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('closes the connection instead of rendering when the response headers were already sent', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new Error('Cannot pipe to a closed or destroyed stream');
    const req = {originalUrl: '/case/123/view-documents/abc', method: 'GET'} as any;
    const res = {
      headersSent: true,
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
      redirect: jest.fn(),
      destroy: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(res.destroy).toHaveBeenCalled();
    expect(res.render).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(getErrorLoggerMock()).toHaveBeenCalledWith(expect.stringContaining('GET /case/123/view-documents/abc'));
  });

  it('preserves the original error response when telemetry flushing rejects', async () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new Error('Original route failure');
    const req = {originalUrl: '/case/123/response', method: 'POST'};
    const res = {locals: {}, status: jest.fn().mockReturnThis(), render: jest.fn()};
    getFlushMock().mockRejectedValueOnce(new Error('Telemetry exporter unavailable'));

    errorMiddleware(err, req, res, jest.fn());
    await Promise.resolve();

    expect(getTrackExceptionMock()).toHaveBeenCalledWith(expect.objectContaining({exception: err}));
    expect(getFlushMock()).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.render).toHaveBeenCalledWith('error', {error: expect.anything()});
  });

  it('does not throw if App Insights default client is unavailable', () => {
    const appInsights = require('applicationinsights');
    appInsights.defaultClient = undefined;

    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new Error('Unexpected failure');
    const req = {originalUrl: '/case/123/response', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    expect(() => errorMiddleware(err, req, res, jest.fn())).not.toThrow();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.render).toHaveBeenCalledWith('error', {error: res.locals.error});
  });

  it('does not track a 500 that was already tracked as a civil-service failure', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = Object.assign(new Error('Claim not found'), {status: 500});
    markAppInsightsExceptionTracked(err);
    const req = {originalUrl: '/case/123/hearing-fee', method: 'GET'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    expect(getFlushMock()).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('does not track App Insights exceptions for 4xx errors', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = {message: 'Bad request', status: 400} as HTTPError;
    const req = {originalUrl: '/case/123/response', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    expect(getFlushMock()).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.render).toHaveBeenCalledWith('error', {error: res.locals.error});
  });

  it('renders the callback errors (422) and does not track App Insights (DTSCCI-5282)', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const callbackErrors = ['There is a technical issue causing a delay. You do not need to do anything. Please come back later.'];
    const err = new CallbackError(callbackErrors);
    const req = {originalUrl: '/case/123/qm/create-query-cya', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.render).toHaveBeenCalledWith('error', expect.objectContaining({
      callbackErrors,
    }));
    expect(res.render).toHaveBeenCalledWith('error', expect.not.objectContaining({
      showGoBackAndAmend: expect.anything(),
      goBackAndAmendUrl: expect.anything(),
    }));
  });

  it('renders field errors on the error page without go back and amend (AC6)', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new CallbackError([], [{id: 'email', message: 'Invalid email'}]);
    const req = {originalUrl: '/some/other/submit', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.render).toHaveBeenCalledWith('error', expect.objectContaining({
      callbackErrors: [],
      fieldErrorMessages: ['Invalid email'],
    }));
    expect(res.render).toHaveBeenCalledWith('error', expect.not.objectContaining({
      showGoBackAndAmend: expect.anything(),
      goBackAndAmendUrl: expect.anything(),
    }));
  });

  it('renders CCD field_errors on the error page when callbackErrors is empty without go back and amend', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    const err = new CallbackError(
      [],
      [{id: 'respondent1.partyEmail', message: 'notanemail is not a valid Email address'}],
    );
    const req = {originalUrl: '/case/123/response/check-answers', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.render).toHaveBeenCalledWith('error', expect.objectContaining({
      callbackErrors: [],
      fieldErrorMessages: ['notanemail is not a valid Email address'],
    }));
    expect(res.render).toHaveBeenCalledWith('error', expect.not.objectContaining({
      showGoBackAndAmend: expect.anything(),
      goBackAndAmendUrl: expect.anything(),
    }));
  });

  describe('stacktrace disclosure (Sonar, DTSCCI-5282 regression)', () => {
    const STACK_MARKER = 'at leakedFrame (/app/src/main/secret/path.ts:12:3)';

    const withStack = (message: string): Error => {
      const err = new Error(message);
      err.stack = `Error: ${message}\n    ${STACK_MARKER}`;
      return err;
    };

    const invoke = (err: Error) => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const res = {locals: {}, status: jest.fn().mockReturnThis(), render: jest.fn()} as any;
      errorMiddleware(err, {originalUrl: '/case/123/response', method: 'GET'} as any, res, jest.fn());
      return res;
    };

    it('does not pass the Error itself to the generic error template', () => {
      const res = invoke(withStack('Unexpected failure'));

      const viewModel = res.render.mock.calls[0][1].error;
      expect(viewModel).not.toBeInstanceOf(Error);
      expect(viewModel).not.toHaveProperty('stack');
    });

    it('does not pass the Error itself to the callback error template', () => {
      const err = new CallbackError(['Please come back later.']);
      err.stack = `Error: callback\n    ${STACK_MARKER}`;

      const res = invoke(err);

      const viewModel = res.render.mock.calls[0][1].error;
      expect(viewModel).not.toBeInstanceOf(Error);
      expect(viewModel).not.toHaveProperty('stack');
    });

    it('keeps the stack out of the view model even when NODE_ENV is development', () => {
      // The previous guard was `env === 'development' ? err : {}`, and NODE_ENV defaults to
      // 'development', so this is the branch that disclosed the stack.
      const nodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      const res = {locals: {}, status: jest.fn().mockReturnThis(), render: jest.fn()} as any;
      try {
        // isolateModules, not resetModules: the latter would hand later tests a fresh
        // applicationinsights mock while the handler kept the original one.
        jest.isolateModules(() => {
          const developmentAppUse = jest.fn();
          const {ErrorHandler: DevelopmentErrorHandler} = require('../../../../main/modules/error');
          new DevelopmentErrorHandler().enableFor({use: developmentAppUse} as any);
          developmentAppUse.mock.calls[1][0](
            withStack('Unexpected failure'), {originalUrl: '/x', method: 'GET'} as any, res, jest.fn(),
          );
        });
      } finally {
        process.env.NODE_ENV = nodeEnv;
      }

      const viewModel = res.render.mock.calls[0][1].error;
      expect(viewModel).toEqual({message: 'Unexpected failure'});
      expect(viewModel).not.toHaveProperty('stack');
    });
  });

  it('does not treat a non-CallbackError that happens to carry callbackErrors as a 422 (DTSCCI-5282)', () => {
    const errorMiddleware = appUse.mock.calls[1][0];
    // An unrelated 5xx that coincidentally has a callbackErrors property must still be
    // tracked as a 500, not masked as a 422 (guarded by instanceof CallbackError).
    const err = Object.assign(new Error('Unexpected failure'), {status: 500, callbackErrors: ['not a real callback error']});
    const req = {originalUrl: '/case/123/response', method: 'POST'} as any;
    const res = {
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
    } as any;

    errorMiddleware(err, req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.status).not.toHaveBeenCalledWith(422);
    expect(getTrackExceptionMock()).toHaveBeenCalled();
  });
  describe('civil-service 401 (DTSCCI-6600)', () => {
    const civilServiceUrl = config.get<string>('services.civilService.url');

    const axios401 = (baseURL: string, status = 401) => {
      const headers = new AxiosHeaders();
      return new AxiosError('Request failed', 'ERR_BAD_REQUEST', {baseURL, headers}, {}, {
        status, statusText: '', headers: {}, config: {headers}, data: {},
      });
    };

    const buildReq = (session: Record<string, unknown>) => ({
      originalUrl: '/dashboard',
      method: 'GET',
      session: {save: jest.fn((cb: (err?: Error) => void) => cb()), ...session},
    }) as any;

    const buildRes = () => ({
      locals: {},
      status: jest.fn().mockReturnThis(),
      render: jest.fn(),
      redirect: jest.fn(),
    }) as any;

    it('clears the user and redirects to sign in', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({user: {id: 'user-1'}});
      const res = buildRes();

      errorMiddleware(axios401(civilServiceUrl), req, res, jest.fn());

      expect(req.session.user).toBeUndefined();
      expect(req.session.reauthOn401At).toEqual(expect.any(Number));
      expect(req.session.save).toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/login');
      expect(res.render).not.toHaveBeenCalled();
      expect(getTrackExceptionMock()).not.toHaveBeenCalled();
    });

    it('passes a session save failure to next', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const saveErr = new Error('redis down');
      const req = buildReq({user: {id: 'user-1'}});
      req.session.save = jest.fn((cb: (err?: Error) => void) => cb(saveErr));
      const res = buildRes();
      const next = jest.fn();

      errorMiddleware(axios401(civilServiceUrl), req, res, next);

      expect(next).toHaveBeenCalledWith(saveErr);
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('renders the error page when the user was re-authenticated moments ago', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({user: {id: 'user-1'}, reauthOn401At: Date.now()});
      const res = buildRes();

      errorMiddleware(axios401(civilServiceUrl), req, res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(req.session.user).toEqual({id: 'user-1'});
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.render).toHaveBeenCalledWith('error', {error: res.locals.error});
    });

    it('re-authenticates again once the previous attempt is older than the window', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({user: {id: 'user-1'}, reauthOn401At: Date.now() - 6 * 60 * 1000});
      const res = buildRes();

      errorMiddleware(axios401(civilServiceUrl), req, res, jest.fn());

      expect(res.redirect).toHaveBeenCalledWith('/login');
    });

    it('renders the error page for a 401 from another service', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({user: {id: 'user-1'}});
      const res = buildRes();

      errorMiddleware(axios401('http://some-other-service'), req, res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.render).toHaveBeenCalledWith('error', {error: res.locals.error});
    });

    it('renders the error page when there is no signed-in user', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({});
      const res = buildRes();

      errorMiddleware(axios401(civilServiceUrl), req, res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('leaves non-401 civil-service errors unchanged', () => {
      const errorMiddleware = appUse.mock.calls[1][0];
      const req = buildReq({user: {id: 'user-1'}});
      const res = buildRes();

      errorMiddleware(axios401(civilServiceUrl, 500), req, res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
      expect(getTrackExceptionMock()).toHaveBeenCalled();
    });
  });
});
