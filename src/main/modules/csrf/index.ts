import csurf from '@dr.pogodin/csurf';
import {createHmac} from 'node:crypto';
import type {Application, Request} from 'express';
import type {AppRequest} from 'models/AppRequest';
import {isTestingSupportDraftUrl} from 'modules/oidc';
import {BASE_ELIGIBILITY_URL, BASE_FIRST_CONTACT_URL, SESSION_EXTEND_URL} from 'routes/urls';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('csrf');

const isExemptForm = (req: Request) => req.path.startsWith(BASE_ELIGIBILITY_URL)
  || req.path.startsWith(BASE_FIRST_CONTACT_URL) || isTestingSupportDraftUrl(req.originalUrl);

export class CSRFToken {
  public enableFor(app: Application): void {
    const protect = csurf({ignoreRequest: isExemptForm});
    app.use((req: AppRequest, res, next) => {
      // Signed-in exempt forms still need a token for the timeout dialog.
      if (!res.locals.user && isExemptForm(req)) return next();

      // Concurrent first page loads must initialise the same secret before either session copy is saved.
      const session = req.session;
      if (session?.user?.accessToken && !session.csrfSecret) {
        session.csrfSecret = createHmac('sha256', session.user.accessToken)
          .update('civil-citizen-ui/csrf:').update(req.sessionID).digest('base64url');
      }
      protect(req, res, err => {
        if (err?.code === 'EBADCSRFTOKEN' && req.method === 'POST' && req.path.toLowerCase().replace(/\/$/, '') === SESSION_EXTEND_URL) {
          req.session = null; // A rejected renewal must not roll the session.
          logger.warn('CSRF token rejected on session renewal');
          return res.status(403).json({extended: false});
        }
        if (err) return next(err);
        res.locals.csrf = req.csrfToken();
        next();
      });
    });
  }
}
