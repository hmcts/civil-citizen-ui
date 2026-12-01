import config from 'config';
import {Request, RequestHandler, Response} from 'express';
import {isUUID} from 'class-validator';
import {getReviewOrder, reviewApplicationReference} from 'services/features/caseProgression/requestForReconsideration/reviewOrder';
import {responseStatus} from 'client/common/civilServiceRequest';
import {CivilServiceClient} from 'client/civilServiceClient';
import {ReconsiderationRejection, ReconsiderationRejectionReason} from 'client/common/error/reconsiderationRejection';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {CaseRole} from 'form/models/caseRoles';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getClaimById} from 'modules/utilityService';
import {
  CONTACT_US_URL, DASHBOARD_URL, MAKE_APPLICATION_TO_COURT, REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL,
  REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL, REQUEST_FOR_RECONSIDERATION_CYA_URL, REQUEST_FOR_RECONSIDERATION_COMMENTS_URL,
  REQUEST_FOR_RECONSIDERATION_URL, VIEW_ORDERS_AND_NOTICES_URL,
} from 'routes/urls';
import {getGaApplicationEntryUrl} from 'services/commons/generalApplicationHelper';
import {getCaseProgressionCancelUrl} from 'services/features/caseProgression/caseProgressionService';
import {getNameRequestForReconsideration, getReviewConfirmationViewData} from 'services/features/caseProgression/requestForReconsideration/requestForReviewContent';
import {translateDraftRequestForReconsiderationToCCD} from 'services/translation/caseProgression/requestForReconsideration/convertToCCDRequestForReconsideration';
import {AcceptedReview, getOrderReviewStatus, isAcceptedReview, loadReviewDraft, recoverReviewOutcomes, ReviewJourney, ReviewSubmission, saveReviewDraft} from 'services/features/caseProgression/requestForReconsideration/reviewSubmission';

const paths = {
  request: {entry: REQUEST_FOR_RECONSIDERATION_URL, answers: REQUEST_FOR_RECONSIDERATION_CYA_URL, confirmation: REQUEST_FOR_RECONSIDERATION_CONFIRMATION_URL},
  comments: {entry: REQUEST_FOR_RECONSIDERATION_COMMENTS_URL, answers: REQUEST_FOR_RECONSIDERATION_COMMENTS_CYA_URL, confirmation: REQUEST_FOR_RECONSIDERATION_COMMENTS_CONFIRMATION_URL},
};

const civilServiceClient = new CivilServiceClient(config.get<string>('services.civilService.url'));
const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('reconsiderationHandlers');

export async function getLiveReviewClaim(claimId: string, req: AppRequest): Promise<Claim | undefined> {
  const claim = await civilServiceClient.retrieveClaimDetails(claimId, req);
  // The CCD citizen callback selects a party using these same two case roles.
  if (claim?.caseRole === CaseRole.CLAIMANT || claim?.caseRole === CaseRole.DEFENDANT) return claim;
}

function outcomeUrl(claimId: string, journey: ReviewJourney, revision?: string): string {
  const url = constructResponseUrlWithIdParams(claimId, paths[journey].answers) + '?notSubmitted=1';
  return revision ? url + `&reviewRevision=${revision}` : url;
}

function guidanceFor(status: ReconsiderationRejectionReason | 'pending' | 'orderChanged'): ReconsiderationRejectionReason {
  return status === 'pending' || status === 'orderChanged' ? 'unknown' : status;
}

function confirmationUrl(claimId: string, receipt: AcceptedReview): string {
  const path = constructResponseUrlWithIdParams(claimId, paths[receipt.acceptedJourney].confirmation);
  if (receipt.acceptedJourney === 'comments') return path;
  return receipt.revision ? path + '?reviewRevision=' + receipt.revision : constructResponseUrlWithIdParams(claimId, VIEW_ORDERS_AND_NOTICES_URL);
}

export function validRevision(value: unknown): string | undefined {
  return typeof value === 'string' && isUUID(value, '4') ? value : undefined;
}

async function renderOutcome(res: Response, claimId: string, reason: ReconsiderationRejectionReason,
  latest?: Claim, receiptQuery?: string, applicationReference?: string) {
  const dashboardUrl = latest ? await getCaseProgressionCancelUrl(claimId, latest) : DASHBOARD_URL;
  const pageTitle = 'PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MICRO_TEXT';
  const contents = new PageSectionBuilder().addMainTitle(pageTitle);
  if (reason === 'ineligible') {
    let applicationUrl = MAKE_APPLICATION_TO_COURT;
    if (latest) {
      try {
        applicationUrl = constructResponseUrlWithIdParams(claimId, await getGaApplicationEntryUrl(latest, true, applicationReference));
      } catch (error) {
        logger.warn(`Could not determine the online application route for case ${claimId}`, error);
      }
    }
    contents.addParagraph('ERRORS.FEATURE_UNAVAILABLE_GUIDANCE_BELOW')
      .addLink('PAGES.QM.CAPTIONS.CHANGE_CASE', applicationUrl)
      .addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.COMMENTS_CONFIRMATION.CONTINUE_TO_FOLLOW_ORDER');
  } else if (reason === 'delayed') {
    contents.addParagraph('COMMON.TECHNICAL_PROBLEMS');
  } else {
    contents.addParagraph('ERRORS.THERE_IS_A_PROBLEM')
      .addLink('COMMON.CONTACT_US_FOR_HELP.TITLE', CONTACT_US_URL);
  }
  contents.addLink('COMMON.BUTTONS.CLOSE_AND_RETURN_TO_CASE_OVERVIEW', dashboardUrl);
  res.render('features/caseProgression/requestForReconsideration/request-for-review.njk', {
    pageTitle, dashboardUrl, requestForReviewContents: contents.build(),
    languageToggleQuery: receiptQuery,
  });
}

export const checkReviewAvailability = (journey: ReviewJourney): RequestHandler => async (req: AppRequest, res, next) => {
  const claimId = getRouteParam(req, 'id');
  const showOutcome = req.method === 'GET' && req.query.notSubmitted === '1';
  const revision = showOutcome ? validRevision(req.query.reviewRevision) : undefined;
  const submission = revision ? new ReviewSubmission(req, revision) : undefined;
  const receiptQuery = revision ? `notSubmitted=1&reviewRevision=${revision}` : 'notSubmitted=1';
  let latest: Claim;
  try {
    latest = await getLiveReviewClaim(claimId, req);
  } catch (error) {
    // Only public guidance can be shown when the live access check is unavailable.
    const status = responseStatus(error);
    if (!req.session.user?.id || (status !== undefined && status < 500)) throw error;
    const receipt = await submission?.status();
    if (!receipt || isAcceptedReview(receipt)) throw error;
    const reason = typeof receipt === 'object' ? 'ineligible' : receipt;
    return renderOutcome(res, claimId, guidanceFor(reason), undefined, receiptQuery);
  }
  if (!latest) return renderOutcome(res, claimId, 'unknown', undefined, showOutcome ? receiptQuery : undefined);
  await recoverReviewOutcomes(req);
  const order = getReviewOrder(latest);
  const receipt = await submission?.status(latest, order);
  if (isAcceptedReview(receipt)) return res.redirect(303, confirmationUrl(claimId, receipt));
  if (typeof receipt === 'string' && receipt !== 'ineligible') {
    return renderOutcome(res, claimId, guidanceFor(receipt), latest, receiptQuery);
  }
  if (typeof receipt === 'object' && receipt.order !== undefined && receipt.order !== order.id) {
    return renderOutcome(res, claimId, 'ineligible', latest, receiptQuery, receipt.applicationReference);
  }

  const version = latest.lastModifiedDate instanceof Date ? latest.lastModifiedDate.toJSON() : latest.lastModifiedDate;
  res.locals.reviewCaseLastModified = version;
  res.locals.reviewClaim = latest;
  res.locals.reviewOrder = order;
  const states = config.get<string[]>('services.civilService.reconsiderationStates');
  const stateUnavailable = latest.ccdState && !states.includes('*') && !states.includes(latest.ccdState);
  const expired = order.deadline !== undefined && Date.now() > order.deadline;
  const field = getNameRequestForReconsideration(latest);
  const orderStatus = await getOrderReviewStatus(req, latest, order, Boolean(stateUnavailable || expired || receipt), version).catch(error => {
    if (!stateUnavailable && !expired && !order.reviewedByParty && !receipt) throw error;
    logger.warn('Could not read the review outcome for a closed order', error);
    return order.reviewedByParty ? 'completed' as const : undefined;
  });
  const completed = typeof orderStatus === 'object' || orderStatus === 'completed';
  if (!stateUnavailable && !expired && !orderStatus && !receipt) return next();
  if (req.method === 'POST') {
    const body = req.body as {reviewRevision?: string; reviewAttempt?: string; textArea?: string};
    const entryAttempt = validRevision(body.reviewAttempt);
    if (req.route.path === paths[journey].entry && entryAttempt && typeof body.textArea === 'string' && (journey === 'request' || body.textArea.length)) {
      const result = await saveReviewDraft(req, field, body.textArea, entryAttempt, order, journey);
      if (typeof result === 'object') return res.redirect(303, confirmationUrl(claimId, result));
    }
    const posted = validRevision(body.reviewRevision);
    const status = posted ? await new ReviewSubmission(req, posted).status(latest, order) : undefined;
    if (isAcceptedReview(status)) return res.redirect(303, confirmationUrl(claimId, status));
    return res.redirect(303, outcomeUrl(claimId, journey, status === 'pending' || status === 'orderChanged' ? posted : undefined));
  }
  if (completed) {
    // An unmatched edit must not receive confirmation for another answer.
    if (showOutcome) return renderOutcome(res, claimId, 'unknown', latest, receiptQuery);
    if (typeof orderStatus === 'object') return res.redirect(303, confirmationUrl(claimId, orderStatus));
    // CCD stores both kinds of submission as a review document.
    return res.redirect(303, constructResponseUrlWithIdParams(claimId, VIEW_ORDERS_AND_NOTICES_URL));
  }
  if (orderStatus === 'pending' || orderStatus === 'orderChanged' || orderStatus === 'unknown' || orderStatus === 'delayed') {
    return renderOutcome(res, claimId, guidanceFor(orderStatus), latest, showOutcome ? receiptQuery : undefined);
  }
  return renderOutcome(res, claimId, 'ineligible', latest, showOutcome ? receiptQuery : undefined, typeof receipt === 'object' ? receipt.applicationReference : undefined);
};

export async function getReviewDraftClaim(claimId: string, req: Request, res: Response): Promise<Claim> {
  const claim = await getClaimById(claimId, req, true);
  // Read legacy answers from the cache, but select the citizen's party from the current case.
  if (res.locals.reviewClaim?.caseRole) claim.caseRole = res.locals.reviewClaim.caseRole;
  return claim;
}

export async function continueReview(req: AppRequest, res: Response, journey: ReviewJourney, claim: Claim, text: string, attempt: string) {
  const claimId = getRouteParam(req, 'id');
  const result = await saveReviewDraft(req, getNameRequestForReconsideration(claim), text, attempt, res.locals.reviewOrder, journey);
  if (typeof result === 'object') return res.redirect(303, confirmationUrl(claimId, result));
  res.redirect(constructResponseUrlWithIdParams(claimId, result === 'saved' ? paths[journey].answers : paths[journey].entry));
}

function failedBeforeSending(error: unknown): boolean {
  const failure = error as NodeJS.ErrnoException & {cause?: NodeJS.ErrnoException};
  const connectionErrors = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID',
    'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN'];
  return [failure, failure?.cause].some(err => err?.syscall === 'connect' || connectionErrors.includes(err?.code));
}

export const submitReview = (journey: ReviewJourney): RequestHandler => async (req: AppRequest, res, next) => {
  const claimId = getRouteParam(req, 'id');
  const revision = validRevision((req.body as {reviewRevision?: string})?.reviewRevision);
  const submission = revision ? new ReviewSubmission(req, revision) : undefined;
  const latest = res.locals.reviewClaim;
  const order = res.locals.reviewOrder;
  const prior = await submission?.status(latest, order);
  if (prior === 'pending' || prior === 'orderChanged') return res.redirect(303, outcomeUrl(claimId, journey, revision));
  if (isAcceptedReview(prior)) return res.redirect(303, confirmationUrl(claimId, prior));
  const draft = await getReviewDraftClaim(claimId, req, res);
  const attempt = await loadReviewDraft(req, draft, res.locals.reviewOrder);
  const field = getNameRequestForReconsideration(draft);
  const saved = draft.caseProgression?.[field];
  const hasAnswers = saved?.revision && typeof saved.textArea === 'string' && (journey === 'request' || saved.textArea.length > 0);
  if (!hasAnswers || !submission || saved.revision !== revision) {
    const path = hasAnswers ? paths[journey].answers : paths[journey].entry;
    res.redirect(303, constructResponseUrlWithIdParams(claimId, path));
    return;
  }
  const update = translateDraftRequestForReconsiderationToCCD(draft);
  const version = res.locals.reviewCaseLastModified;
  const reserved = await submission.reserve({field, attempt, journey, text: saved.textArea}, latest, order, version);
  if (reserved !== 'reserved') {
    if (reserved === 'unavailable') {
      // Another tab may already have sent this answer. Keep its receipt authoritative.
      try {
        if (await submission.status()) return res.redirect(303, outcomeUrl(claimId, journey, revision));
      } catch {
        return renderOutcome(res, claimId, 'unknown', latest);
      }
      return renderOutcome(res, claimId, 'delayed', latest);
    }
    if (typeof reserved === 'object') return res.redirect(303, confirmationUrl(claimId, reserved));
    if (reserved === 'stale') return res.redirect(303, constructResponseUrlWithIdParams(claimId, paths[journey].answers));
    return res.redirect(303, outcomeUrl(claimId, journey, reserved === 'pending' ? revision : undefined));
  }
  let submitted: Claim;
  try {
    submitted = await civilServiceClient.submitRequestForReconsideration(claimId, update, req);
  } catch (error) {
    const status = responseStatus(error);
    if ((status >= 400 && status < 500 && status !== 408) || (status === undefined && failedBeforeSending(error))) {
      const reason = error instanceof ReconsiderationRejection ? error.reason : undefined;
      const applicationReference = reason === 'ineligible' ? reviewApplicationReference(order, revision) : undefined;
      try {
        await submission.recordOutcome({version, reason, applicationReference});
      } catch (releaseError) {
        logger.warn(`Could not record the review submission outcome for case ${claimId}`, releaseError);
        await recoverReviewOutcomes(req);
        if (reason) return renderOutcome(res, claimId, reason, latest, 'notSubmitted=1&reviewRevision=' + revision, applicationReference);
      }
    }
    if (!(error instanceof ReconsiderationRejection)) return next(error);
    res.redirect(303, outcomeUrl(claimId, journey, revision));
    return;
  }
  // CCD starts the event independently of our preflight. A different order in its
  // response cannot confirm the order the citizen saw, and the write cannot be repeated.
  const returnedOrder = submitted && getReviewOrder(submitted);
  if (order && order.id !== (returnedOrder?.id ?? '')) {
    try {
      await submission.recordOutcome({reason: 'orderChanged', returnedOrder: returnedOrder?.id ?? ''});
    } catch (error) {
      logger.warn(`Could not record the changed order for case ${claimId}`, error);
      await recoverReviewOutcomes(req);
      return renderOutcome(res, claimId, 'unknown', latest, 'notSubmitted=1&reviewRevision=' + revision);
    }
    return res.redirect(303, outcomeUrl(claimId, journey, revision));
  }
  let recorded = false;
  try {
    recorded = await submission.accept(submitted);
  } catch (error) {
    logger.warn(`Could not record CCD acceptance of the review for case ${claimId}`, error);
  }
  if (!recorded && journey === 'request') {
    // CCD confirmed this write. Show its document even if Redis cannot store the receipt.
    const lang = req.query.lang || req.cookies.lang;
    const dashboardUrl = await getCaseProgressionCancelUrl(claimId, latest);
    return res.render('features/caseProgression/requestForReconsideration/confirmation.njk', {
      ...getReviewConfirmationViewData(claimId, latest, lang, dashboardUrl, submission.confirmation(submitted)),
      languageToggleQuery: 'notSubmitted=1&reviewRevision=' + revision,
    });
  }
  res.redirect(confirmationUrl(claimId, {acceptedJourney: journey, revision}));
};
