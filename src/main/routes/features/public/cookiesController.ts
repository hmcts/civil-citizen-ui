import {RequestHandler, Response, Router} from 'express';
import {AppRequest} from 'models/AppRequest';
import {CookiesModel} from 'form/models/cookies';
import {
  COOKIES_URL,
  DASHBOARD_URL,
} from 'routes/urls';

const cookiesController = Router();
const cookiesViewPath = 'features/public/cookies/cookies-view';
const pageTitle = 'PAGES.COOKIES.TITLE';

export const defaultCookiePreferences = {
  analytics: 'off',
  apm: 'off',
};

cookiesController.get(COOKIES_URL, (req: AppRequest, res: Response) => {
  const cookiePreferences = req.cookies['money-claims-cookie-preferences'] ? JSON.parse(req.cookies['money-claims-cookie-preferences']) : defaultCookiePreferences;
  res.render(cookiesViewPath, {redirectUrl: DASHBOARD_URL, cookiePreferences, pageTitle});
});

cookiesController.post(COOKIES_URL, (async (req: AppRequest<CookiesModel>, res: Response) => {
  const cookie = req.cookies['money-claims-cookie-preferences'] ? JSON.parse(req.cookies['money-claims-cookie-preferences']) : {};
  cookie.analytics = req.body.analytics;
  cookie.apm = req.body.apm;
  res.cookie('money-claims-cookie-preferences', cookie, {sameSite: 'lax'});
  // The incoming request cookie predates a withdrawal submitted on this page.
  if (cookie.apm !== 'on') {
    res.locals.apmConsentGranted = false;
  }
  res.render(cookiesViewPath, {
    cookiePreferences: cookie,
    redirectUrl: DASHBOARD_URL,
    pageTitle,
  });
}) as RequestHandler);

export default cookiesController;
