import {NextFunction, Router, Response} from 'express';
import {AppRequest} from 'models/AppRequest';
import type {createSessionStore} from 'modules/sessionStore';
import {SESSION_EXTEND_URL, SESSION_TIMEOUT_URL} from 'routes/urls';

const sessionTimeoutController = Router();

// Handle the browser's status check before page middleware can roll or clear cookies.
export const checkSessionStatus = (store: ReturnType<typeof createSessionStore>) => async (req: AppRequest, res: Response, next: NextFunction) => {
  if (req.headers.accept !== 'application/json') return next();
  const signedIn = !!req.session?.user;
  req.session = null;
  if (!signedIn) return res.json({expired: true});

  const remainingMs = await store.remainingMs(req.sessionID).catch((): null => null);
  // Redis distinguishes a missing key (-2) from a key with no expiry (-1).
  if (remainingMs === -2) return res.json({expired: true});
  if (remainingMs === null || remainingMs < 0) return res.sendStatus(503);
  // Older pages still read expiresAt.
  return res.status(409).json({expired: false, remainingMs, expiresAt: Date.now() + remainingMs});
};

sessionTimeoutController.post(SESSION_EXTEND_URL, (req: AppRequest, res: Response) => {
  if (!req.session?.user) {
    return res.status(401).json({extended: false});
  }

  // Persist the renewal before acknowledging it. `touch()` updates the
  // expiry, but responding before the store callback completes can leave the
  // browser believing it has a live session when Redis has already expired
  // it (or when the renewal failed).
  req.session.sessionExtendedAt = Date.now();
  req.session.touch();
  return req.session.save((error) => {
    if (error) {
      return res.status(401).json({extended: false});
    }
    const expiresAt = req.session.cookie.expires?.getTime()
      || Date.now() + (req.session.cookie.maxAge || 0);
    return res.status(200).json({extended: true, expiresAt});
  });
});

sessionTimeoutController.get(SESSION_TIMEOUT_URL, (req: AppRequest, res: Response) => {
  if (req.session?.user && req.query?.loggedOut !== '1') {
    return res.status(409).json({
      expired: false,
      expiresAt: req.session.cookie?.expires?.getTime()
        || Date.now() + (req.session.cookie?.maxAge || 0),
    });
  }

  // Avoid rendering the timeout warning on the signed-out page (locals were set earlier).
  res.locals.user = undefined;
  res.locals.sessionTimeout = undefined;

  // The session may have expired in the store while its browser cookie is
  // still present. Clear both cookie parts so "Sign in again" starts a new
  // authentication journey instead of being redirected back here.
  if (typeof res.clearCookie === 'function') {
    res.clearCookie('citizen-ui-session', {path: '/'});
    res.clearCookie('citizen-ui-session.sig', {path: '/'});
  }

  const renderTimeoutPage = () => {
    res.render('features/public/session-timeout', {
      pageTitle: 'PAGES.SESSION_TIMEOUT.PAGE_TITLE',
    });
  };

  if (req.session) {
    // The timeout is already the end of the local session. Destroy it here
    // instead of redirecting through /logout, which can return with the stale
    // browser cookie and create a redirect loop.
    return req.session.destroy(() => renderTimeoutPage());
  }

  return renderTimeoutPage();
});

export default sessionTimeoutController;
