import {createHmac} from 'node:crypto';
import type {AppRequest} from 'models/AppRequest';

// Concurrent requests for the same session can reach different pods. Each pod
// derives the same CSRF secret from the server-side access token and the session ID.
export function ensureSessionCsrfSecret(req: AppRequest): void {
  const session = req.session;
  if (session?.user?.accessToken && req.sessionID && !session.csrfSecret) {
    session.csrfSecret = createHmac('sha256', session.user.accessToken)
      .update('civil-citizen-ui/csurf/v1\0')
      .update(req.sessionID)
      .digest('base64url');
  }
}
