import {Application, NextFunction, Request, Response} from 'express';
import config from 'config';
import {isAxiosError} from 'axios';
import {AppRequest, PaymentConfirmationContext} from 'models/AppRequest';
import {getOidcResponse, getSessionIssueTime, getUserDetails, OidcResponse} from '../../app/auth/user/oidc';
import {isHmctsAccessMigrationEnabled} from '../../app/auth/launchdarkly/launchDarklyClient';
import {
  ASSIGN_CLAIM_URL,
  BASE_ELIGIBILITY_URL,
  BASE_FIRST_CONTACT_URL,
  CALLBACK_URL,
  CLAIMANT_TASK_LIST_URL,
  DASHBOARD_URL,
  ENTER_CLAIM_NUMBER_URL,
  MAKE_CLAIM,
  RETURN_TO_CLAIM_URL,
  TESTING_SUPPORT_URL,
  SIGN_IN_URL,
  SIGN_OUT_URL,
  UNAUTHORISED_URL,
  ACCESSIBILITY_STATEMENT_URL,
  CONTACT_US_URL,
  TERMS_AND_CONDITIONS_URL,
  PRIVACY_POLICY_URL,
  CONTACT_CNBC_URL,
  CONTACT_MEDIATION_URL,
  HEARING_FEE_PAYMENT_CONFIRMATION_URL,
  CLAIM_FEE_PAYMENT_CONFIRMATION_URL,
  APPLICATION_FEE_PAYMENT_CONFIRMATION_URL,
  SESSION_EXTEND_URL,
  SESSION_TIMEOUT_URL,
} from 'routes/urls';

import {
  getPaymentConfirmationUrl,
  saveOriginalPaymentConfirmationUrl,
  deletePaymentConfirmationUrl, getUserId,
} from 'modules/draft-store/paymentSessionStoreService';
import {FeeType} from 'form/models/helpWithFees/feeType';
import {recordCallbackDiagnostics} from './callbackDiagnostics';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('IDAMlogs');

const requestIsForAssigningClaimForDefendant = (req: Request): boolean => {
  return req.originalUrl.startsWith(ASSIGN_CLAIM_URL);
};

const isPaymentConfirmationUrl = (req: Request): boolean => {
  const paymentUrls = [
    HEARING_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0],
    CLAIM_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0],
    APPLICATION_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0],
  ];
  return paymentUrls.some(url => req.originalUrl.startsWith(url));
};

const requestIsForClaimIssueTaskList = (req: Request): boolean => {
  return req.originalUrl.startsWith(CLAIMANT_TASK_LIST_URL);
};

const requestIsForPinAndPost = (req: Request): boolean => {
  return req.originalUrl.startsWith(BASE_FIRST_CONTACT_URL);
};

const requestIsForDownloadPdf = (req: Request): boolean => {
  return req.originalUrl.includes('/documents/');
};

const isEligibilityPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(BASE_ELIGIBILITY_URL);
};

const isAccessibilityStatementPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(ACCESSIBILITY_STATEMENT_URL);
};

const isContactUsPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(CONTACT_US_URL);
};

const isWebchatPage = (requestUrl: string): boolean => {
  return [CONTACT_CNBC_URL, CONTACT_MEDIATION_URL].some(url => requestUrl.startsWith(url));
};

const isTermAndConditionsPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(TERMS_AND_CONDITIONS_URL);
};

const isPrivacyPolicyPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(PRIVACY_POLICY_URL);
};

const isSessionTimeoutPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(SESSION_TIMEOUT_URL);
};

export const isSessionExtendUrl = (requestUrl: string): boolean => {
  return requestUrl.startsWith(SESSION_EXTEND_URL);
};

const isMakeClaimPage = (requestUrl: string): boolean => {
  return requestUrl.startsWith(MAKE_CLAIM);
};

const buildAssignClaimUrlWithId = (req: AppRequest): string => {
  req.session.assignClaimURL = undefined;
  return `${ASSIGN_CLAIM_URL}`;
};

export const isTestingSupportDraftUrl = (requestUrl: string): boolean => {
  return requestUrl.startsWith(TESTING_SUPPORT_URL);
};

const getPaymentConfirmationContextFromUrl = (url: string): PaymentConfirmationContext | undefined => {
  const claimId = getClaimId(url);
  const feeType = getFeeTypeFromUrl(url);

  if (!claimId || !feeType) {
    return undefined;
  }

  return {claimId, feeType};
};

const clearPaymentConfirmationContext = (req: AppRequest): void => {
  req.session.paymentConfirmationContext = undefined;
};

const saveSession = (req: AppRequest): Promise<void> => new Promise((resolve, reject) => {
  req.session.save((err) => (err ? reject(err) : resolve()));
});

const reloadSession = (req: AppRequest): Promise<boolean> => new Promise((resolve, reject) => {
  req.session.reload((reloadError: NodeJS.ErrnoException) => {
    if (!reloadError) {
      resolve(true);
      return;
    }
    if (reloadError.message === 'failed to load session' || reloadError.code === 'ENOENT') {
      resolve(false);
      return;
    }
    reject(reloadError);
  });
});

const isRecoverableInvalidGrant = (error: unknown): boolean =>
  isAxiosError(error) && error.response?.status === 400 && error.response?.data?.error === 'invalid_grant';

const redirectAfterInvalidGrant = async (req: AppRequest, res: Response, citizenRole: string): Promise<void> => {
  const sessionExists = await reloadSession(req);
  const user = sessionExists ? req.session.user : undefined;
  if (!user?.accessToken) {
    res.redirect(SIGN_IN_URL);
    return;
  }
  res.redirect(user.roles?.includes(citizenRole) ? DASHBOARD_URL : UNAUTHORISED_URL);
};

const redirectSavedJourney = async (req: AppRequest, res: Response): Promise<boolean> => {
  if (!(req.session.assignClaimURL || req.session.claimIssueTasklist)) {
    return false;
  }
  await saveSession(req);
  if (req.session.assignClaimURL) {
    res.redirect(buildAssignClaimUrlWithId(req));
    return true;
  }
  if (req.session.claimIssueTasklist) {
    req.session.claimIssueTasklist = undefined;
    res.redirect(CLAIMANT_TASK_LIST_URL);
    return true;
  }
  res.redirect(UNAUTHORISED_URL);
  return true;
};

const redirectAfterLogin = async (req: AppRequest, res: Response): Promise<void> => {
  logger.info('login user id ', req.session.user.id);
  const {context, paymentConfirmationUrl} = await resolvePaymentConfirmationUrl(
    req.session.user.id,
    req.originalUrl,
    req.session.paymentConfirmationContext,
  );
  logger.info('Payment confirmation URL lookup completed');
  await saveSession(req);
  if (paymentConfirmationUrl) {
    await deletePaymentConfirmationUrl(context?.claimId, context?.feeType, req.session.user.id);
    clearPaymentConfirmationContext(req);
    res.redirect(paymentConfirmationUrl);
    return;
  }
  clearPaymentConfirmationContext(req);
  // Ensure the ID token is persisted before the browser can follow the
  // redirect and immediately request /logout.
  await saveSession(req);
  res.redirect(DASHBOARD_URL);
};

const resolvePaymentConfirmationUrl = async (userId: string, originalUrl: string, sessionContext?: PaymentConfirmationContext) => {
  const context = getPaymentConfirmationContextFromUrl(originalUrl) || sessionContext;
  const paymentConfirmationUrl = await getPaymentConfirmationUrl(context?.claimId, context?.feeType, userId);
  const resolvedContext = paymentConfirmationUrl
    ? getPaymentConfirmationContextFromUrl(paymentConfirmationUrl) || context
    : context;

  return {context: resolvedContext, paymentConfirmationUrl};
};

export class OidcMiddleware {
  public enableFor(app: Application): void {
    const loginUrl: string = config.get('services.idam.authorizationURL');
    const clientId: string = config.get('services.idam.clientID');
    const redirectUri: string = config.get('services.idam.callbackURL');
    const citizenRole: string = config.get('services.idam.citizenRole');
    const scope: string = config.get('services.idam.scope');
    const idamUrlLogin: string = loginUrl + '?client_id=' + clientId + '&response_type=code&redirect_uri=' + encodeURI(redirectUri) + scope;
    const idamSignOutUrl: string = config.get('services.idam.terminateSessionURL');
    const applicationUrl: string = config.get('services.idam.signOutCallBackURL');

    app.get(SIGN_IN_URL, async (req: AppRequest, res: Response) => {
      // Log the resolved LaunchDarkly flag value on every sign-in so we can confirm in the
      // environment logs whether hmcts-access-migration-enabled is actually toggling.
      // NOTE: the flag does NOT change idamUrlLogin - the /login vs /o/authorize entry point
      // is set by the IDAM_WEB_URL env var (config services.idam.authorizationURL), not by the flag.
      try {
        const hmctsAccessMigrationEnabled = await isHmctsAccessMigrationEnabled();
        logger.info(`hmcts-access-migration-enabled flag = ${hmctsAccessMigrationEnabled}; redirecting to IDAM login URL: ${idamUrlLogin}`);
      } catch (err) {
        logger.error('Failed to read hmcts-access-migration-enabled flag', err);
      }
      const prompt = req.query.prompt === 'login' ? '&prompt=login' : '';
      res.redirect(idamUrlLogin + prompt);
    });

    app.get(CALLBACK_URL, async (req: AppRequest, res: Response) => {
      try {
        if (typeof req.query.code !== 'string') {
          return res.redirect(DASHBOARD_URL);
        }

        const recordGrantOutcome = recordCallbackDiagnostics(req, res, (message, details) => logger.info(message, details));
        // Only an explicitly rejected grant is recoverable. Other IDAM and
        // session-store failures must retain their normal error handling.
        let responseData: OidcResponse;
        try {
          responseData = await getOidcResponse(redirectUri, req.query.code);
          recordGrantOutcome('accepted');
        } catch (error) {
          if (!isRecoverableInvalidGrant(error)) {
            recordGrantOutcome('failed');
            throw error;
          }
          recordGrantOutcome('invalid_grant');
          // A concurrent callback may have saved a login after this request
          // loaded its session. Read the shared store instead of trusting that
          // stale snapshot or sharing token responses between requests/pods.
          await redirectAfterInvalidGrant(req, res, citizenRole);
          return;
        }
        req.session.user = getUserDetails(responseData);
        req.session.issuedAt = getSessionIssueTime(responseData);

        // A saved journey must not send a non-citizen back through sign-in.
        if (!req.session.user.roles?.includes(citizenRole)) {
          return res.redirect(UNAUTHORISED_URL);
        }
        if (await redirectSavedJourney(req, res)) {
          return;
        }
        await redirectAfterLogin(req, res);
        return;
      } catch (err) {
        logger.error('Error in the callback of idam', err);
        throw err;
      }
    });

    app.get(SIGN_OUT_URL, (req: AppRequest, res: Response) => {
      const params = new URLSearchParams({
        'id_token_hint': req.session.user?.idToken || '',
        'post_logout_redirect_uri': applicationUrl,
      });

      req.session.destroy(() => {
        res.clearCookie('citizen-ui-session', {path: '/'});
        res.clearCookie('citizen-ui-session.sig', {path: '/'});
        res.redirect(idamSignOutUrl + '?' + params.toString());
      });
    });

    app.get('/', (_req: AppRequest, res: Response) => {
      res.redirect(DASHBOARD_URL);
    });

    app.get(RETURN_TO_CLAIM_URL, (_req: AppRequest, res: Response) => {
      res.redirect(DASHBOARD_URL);
    });

    app.get(ENTER_CLAIM_NUMBER_URL, (_req: AppRequest, res: Response) => {
      res.redirect(DASHBOARD_URL);
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const appReq: AppRequest = <AppRequest>req;
        if (appReq.session?.user) {
          if (appReq.session.user.roles?.includes(citizenRole)) {
            return next();
          }
        }

        // A verified PIN in Post journey has an anonymous session before sign-in.
        const isFirstContactClaimAssignment =
          req.method === 'GET' &&
          req.path === ASSIGN_CLAIM_URL &&
          !appReq.session?.user &&
          !!appReq.session?.firstContact?.claimId &&
          !!appReq.session?.firstContact?.pin;

        // Public pages (eligibility, make-claim, contact us, etc.) never need a signed-in user,
        // so they are let through before the session-timeout check. Otherwise an anonymous
        // session cookie set by a public page (e.g. /make-claim) sends a new visitor to
        // "You have been signed out" on the next page.
        if (
          req.path === UNAUTHORISED_URL ||
          requestIsForPinAndPost(req) ||
          requestIsForDownloadPdf(req) ||
          isEligibilityPage(req.originalUrl) ||
          isMakeClaimPage(req.originalUrl) ||
          isTestingSupportDraftUrl(req.originalUrl) ||
          isAccessibilityStatementPage(req.originalUrl) ||
          isContactUsPage(req.originalUrl) ||
          isTermAndConditionsPage(req.originalUrl) ||
          isPrivacyPolicyPage(req.originalUrl) ||
          isWebchatPage(req.originalUrl) ||
          isSessionTimeoutPage(req.originalUrl) ||
          isSessionExtendUrl(req.originalUrl)
        ) {
          return next();
        }

        // A session cookie with no authenticated session means the session
        // expired or was signed out in another tab. Show the timeout page so
        // form submissions do not silently send the user back to the
        // dashboard/sign-in journey.
        // Logout must remain reachable when the browser has a stale session
        // cookie. Otherwise an expired local session is redirected to the
        // timeout page before the logout handler can clear the IDAM session.
        if (
          req.cookies?.['citizen-ui-session'] &&
          // First-contact journeys can have valid anonymous sessions.
          !requestIsForPinAndPost(req) &&
          !isFirstContactClaimAssignment &&
          !isSessionTimeoutPage(req.originalUrl) &&
          !req.originalUrl.startsWith(SIGN_OUT_URL)
        ) {
          return res.redirect(SESSION_TIMEOUT_URL);
        }

        if (requestIsForAssigningClaimForDefendant(req)) {
          appReq.session.assignClaimURL = ASSIGN_CLAIM_URL;
        }
        if (requestIsForClaimIssueTaskList(req)) {
          appReq.session.claimIssueTasklist = true;
        }

        logger.info('Processing authenticated redirect');
        if (isPaymentConfirmationUrl(req)) {
          logger.info('Payment confirmation redirect detected');

          const paymentConfirmationContext = getPaymentConfirmationContextFromUrl(req.originalUrl);
          if (paymentConfirmationContext) {
            appReq.session.paymentConfirmationContext = paymentConfirmationContext;
            const userIdExtracted = await getUserId(paymentConfirmationContext.claimId, paymentConfirmationContext.feeType);
            if (userIdExtracted) {
              await saveOriginalPaymentConfirmationUrl(paymentConfirmationContext.claimId, paymentConfirmationContext.feeType, userIdExtracted, req.originalUrl);
              logger.info(`Saved Payment Confirmation URL for claimId: ${paymentConfirmationContext.claimId} userId: ${userIdExtracted}`);
            } else {
              logger.warn(`user id does not exist from claim id: ${paymentConfirmationContext.claimId} `);
            }
          } else {
            logger.error('Claim id does not exist for payment confirmation URL');
          }
        }

        return res.redirect(SIGN_IN_URL);
      } catch (err) {
        logger.error('Error in the middleware of while session check ', err);
        throw err;
      }
    });
  }
}

export const getClaimId = (originalUrl: string) => {
  const regex = /\/(\d{16})\//;
  const match = regex.exec(originalUrl);
  if (match && match.length >=2 && match[1].length === 16) {
    return match[1];
  }
};

export const getFeeTypeFromUrl = (url: string): FeeType | undefined => {
  if (url.includes(HEARING_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0])) return FeeType.HEARING;
  if (url.includes(CLAIM_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0])) return FeeType.CLAIMISSUED;
  if (url.includes(APPLICATION_FEE_PAYMENT_CONFIRMATION_URL.split('/:id')[0])) return FeeType.GENERALAPPLICATION;
  return undefined;
};
