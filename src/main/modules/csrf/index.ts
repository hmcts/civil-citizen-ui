import csurf from '@dr.pogodin/csurf';
import type {Application, Request} from 'express';
import {isTestingSupportDraftUrl} from 'modules/oidc';
import {BASE_ELIGIBILITY_URL, BASE_FIRST_CONTACT_URL} from 'routes/urls';
import type {AppRequest} from 'models/AppRequest';
import {ensureSessionCsrfSecret} from './sessionSecret';

const isExemptForm = (req: Request): boolean =>
  req.path.startsWith(BASE_ELIGIBILITY_URL)
  || req.path.startsWith(BASE_FIRST_CONTACT_URL)
  || isTestingSupportDraftUrl(req.originalUrl);

export class CSRFToken {
  public enableFor(app: Application): void {
    const protect = csurf({ignoreRequest: isExemptForm});
    app.use((req, res, next) => {
      // Signed-in users need a renewal token even on exempt forms, including
      // when we show the form again after a validation error.
      if (!res.locals.user && isExemptForm(req)) {
        return next();
      }
      // Initialise the CSRF secret for sessions that predate this change.
      ensureSessionCsrfSecret(req as AppRequest);
      protect(req, res, (err) => {
        if (err) return next(err);
        res.locals.csrf = req.csrfToken();
        next();
      });
    });
  }
}
