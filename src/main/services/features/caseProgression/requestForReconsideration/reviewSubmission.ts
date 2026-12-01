import {createHash, randomUUID} from 'crypto';
import {Request} from 'express';
import {app} from '../../../../app-instance';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {CaseProgression} from 'models/caseProgression/caseProgression';
import {generateRedisKey, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {getTTLDaysForCategory, TTLCategory} from 'modules/draft-store/ttlConfig';
import {ReconsiderationRejectionReason} from 'client/common/error/reconsiderationRejection';
import {getReviewOrder, ReviewOrder} from './reviewOrder';
import {getNameRequestForReconsideration} from './requestForReviewContent';
import {documentIdExtractor} from 'common/utils/stringUtils';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('reviewSubmission');
export type ReviewJourney = 'request' | 'comments';
type ReviewField = 'requestForReviewClaimant' | 'requestForReviewDefendant';
export interface AcceptedReview {
  acceptedJourney: ReviewJourney;
  revision?: string;
  field?: ReviewField;
  documentId?: string;
  deadline?: string;
}
interface RejectedReview {
  applicationReference: string;
  order?: string;
  field?: ReviewField;
}
type OrderStatus = AcceptedReview | ReconsiderationRejectionReason | 'pending' | 'orderChanged' | undefined;
type ReviewSubmissionStatus = OrderStatus | RejectedReview;
type SaveResult = AcceptedReview | 'saved' | 'stale';

export function isAcceptedReview(status: ReviewSubmissionStatus): status is AcceptedReview {
  return typeof status === 'object' && 'acceptedJourney' in status;
}

function acceptedReview(value?: string, revision?: string): AcceptedReview | undefined {
  if (value?.startsWith('accepted:')) return JSON.parse(value.slice('accepted:'.length));
  // Older receipts recorded only the journey.
  if (value === 'request' || value === 'comments') return {acceptedJourney: value, revision};
}

const hashAnswer = (text: string) => createHash('sha256').update(text).digest('hex');

const ttl = () => getTTLDaysForCategory(TTLCategory.JOURNEY_CACHE) * 86400;
const prefix = (req: Request) => `review-submission:{${generateRedisKey(req as AppRequest)}}`;

// Keep this draft outside the general case cache. A completed application can delete that cache.
const loadDraft = `
  local previousVersion = tonumber(redis.call('HGET', KEYS[1], 'caseVersion')) or 0
  local version = tonumber(ARGV[8])
  if version > 0 and version < previousVersion and redis.call('HGET', KEYS[1], 'order') ~= ARGV[6] then
    return {'', redis.call('HGET', KEYS[1], 'text'), ''}
  end
  if redis.call('EXISTS', KEYS[1]) == 0 then
    redis.call('HSET', KEYS[1], 'attempt', ARGV[1])
    if ARGV[2] == 'yes' then redis.call('HSET', KEYS[1], 'text', ARGV[3], 'revision', ARGV[4]) end
    redis.call('HSET', KEYS[1], 'order', ARGV[6])
    redis.call('EXPIRE', KEYS[1], ARGV[5])
  elseif ARGV[7] == 'yes' and (redis.call('HGET', KEYS[1], 'order') or '') ~= ARGV[6] then
    redis.call('HDEL', KEYS[1], 'revision')
    redis.call('HSET', KEYS[1], 'order', ARGV[6], 'attempt', ARGV[1])
    redis.call('EXPIRE', KEYS[1], ARGV[5])
  end
  if version > previousVersion then redis.call('HSET', KEYS[1], 'caseVersion', ARGV[8]) end
  return redis.call('HMGET', KEYS[1], 'attempt', 'text', 'revision')
`;

// Import a legacy case-cache draft once, then overlay the authoritative answers for existing presenters.
export async function loadReviewDraft(req: Request, claim: Claim, order?: ReviewOrder): Promise<string> {
  const field = getNameRequestForReconsideration(claim);
  const legacy = claim.caseProgression?.[field];
  const sameOrder = !order?.id || getReviewOrder(claim).id === order.id;
  const legacyRevision = sameOrder ? legacy?.revision : undefined;
  const [attempt, textArea, revision] = await app.locals.draftStoreClient.eval(loadDraft, 1,
    `${prefix(req)}:${field}`, randomUUID(), typeof legacy?.textArea === 'string' ? 'yes' : 'no',
    legacy?.textArea ?? '', legacyRevision ?? '', ttl(), order?.id ?? '', order ? 'yes' : 'no', order?.caseVersion ?? 0);
  // Remove the imported copy only after the independent key exists. A later cache refresh
  // must not bring back an answer that the citizen cancelled or already submitted.
  if (typeof legacy?.textArea === 'string') {
    await updateJourneyClaim(generateRedisKey(req as AppRequest), current => {
      const cached = current?.caseProgression?.[field];
      if (!cached || cached.revision !== legacy.revision || cached.textArea !== legacy.textArea) return;
      delete current.caseProgression[field];
      return current;
    }).catch(error => logger.warn('Could not remove the migrated review from the case cache', error));
  }
  claim.caseProgression = Object.assign(new CaseProgression(), claim.caseProgression);
  if (typeof textArea === 'string') claim.caseProgression[field] = {textArea, revision: revision || undefined};
  else delete claim.caseProgression[field];
  return attempt;
}

const saveDraft = `
  if redis.call('EXISTS', KEYS[2]) == 1 then
    local accepted = redis.call('HMGET', KEYS[2], 'journey', 'answerHash', 'nextAttempt', 'receipt')
    if accepted[1] == ARGV[8] and accepted[2] == ARGV[7] then return accepted[4] or accepted[1] end
    if accepted[2] ~= ARGV[7] and redis.call('HGET', KEYS[1], 'attempt') == accepted[3]
        and redis.call('HEXISTS', KEYS[1], 'text') == 0 then
      redis.call('HSET', KEYS[1], 'text', ARGV[2])
      redis.call('EXPIRE', KEYS[1], ARGV[4])
    end
    return 'stale'
  end
  local current = redis.call('HGET', KEYS[1], 'attempt')
  if current ~= ARGV[1] then return 'stale' end
  if (redis.call('HGET', KEYS[1], 'order') or '') ~= ARGV[5] then
    local version = tonumber(ARGV[6])
    local seen = tonumber(redis.call('HGET', KEYS[1], 'caseVersion')) or 0
    if version == 0 or version >= seen then
      redis.call('HSET', KEYS[1], 'text', ARGV[2], 'attempt', ARGV[3], 'order', ARGV[5], 'caseVersion', ARGV[6])
      redis.call('HDEL', KEYS[1], 'revision')
      redis.call('EXPIRE', KEYS[1], ARGV[4])
    end
    return 'stale'
  end
  local revision = redis.call('HGET', KEYS[1], 'revision')
  if not revision or revision == '' or redis.call('HGET', KEYS[1], 'text') ~= ARGV[2] then
    redis.call('HSET', KEYS[1], 'text', ARGV[2], 'revision', ARGV[3])
  end
  redis.call('EXPIRE', KEYS[1], ARGV[4])
  return 'saved'
`;

export async function saveReviewDraft(req: Request, field: ReviewField, textArea: string, attempt: string, order: ReviewOrder, journey: ReviewJourney): Promise<SaveResult> {
  if (typeof textArea !== 'string') return 'stale';
  const key = `${prefix(req)}:${field}`;
  const result = await app.locals.draftStoreClient.eval(saveDraft, 2, key, `${key}:accepted:${order.id}:${attempt}`,
    attempt, textArea, randomUUID(), ttl(), order.id, order.caseVersion, hashAnswer(textArea), journey);
  return acceptedReview(result) ?? result;
}

export async function discardReviewDraft(req: Request, field: ReviewField, token: string): Promise<void> {
  const key = `${prefix(req)}:${field}`;
  await app.locals.draftStoreClient.eval(`
    local token = redis.call('HGET', KEYS[1], 'revision')
    if not token or token == '' then token = redis.call('HGET', KEYS[1], 'attempt') end
    if token ~= ARGV[3] then return end
    redis.call('HDEL', KEYS[1], 'text', 'revision')
    redis.call('HSET', KEYS[1], 'attempt', ARGV[1])
    redis.call('EXPIRE', KEYS[1], ARGV[2])
  `, 1, key, randomUUID(), ttl(), token);
}

// Both routes submit the same CCD event. Check the live case version, the draft the citizen
// actually saw, and the per-case reservation together before calling CCD.
const reserve = `
  local accepted = redis.call('GET', KEYS[2])
  if accepted == 'request' or accepted == 'comments' or (accepted and string.sub(accepted, 1, 9) == 'accepted:') then return accepted end
  local pending = redis.call('GET', KEYS[1])
  -- A reconnect may replay this command. Recheck the draft and eligibility
  -- atomically before granting this HTTP request its own reservation again.
  if pending == ARGV[1] then
    redis.call('DEL', KEYS[1])
    if accepted == pending then redis.call('DEL', KEYS[2]) end
    pending = false
  end
  if accepted == 'orderChanged' or redis.call('EXISTS', KEYS[6]) == 1 then return 'orderChanged' end
  if redis.call('EXISTS', KEYS[3]) == 1 then return 'ineligible' end
  if ARGV[3] ~= '' and redis.call('EXISTS', KEYS[4]) == 1 then return 'ineligible' end
  if redis.call('HGET', KEYS[5], 'revision') ~= ARGV[4] or redis.call('HGET', KEYS[5], 'attempt') ~= ARGV[5] then return 'stale' end
  if pending then
    if accepted ~= pending then redis.call('SET', KEYS[2], 'waiting:' .. pending, 'EX', ARGV[2]) end
    return 'pending'
  end
  redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
  redis.call('SET', KEYS[2], ARGV[1], 'EX', ARGV[2])
  return 'reserved'
`;

const recordOutcome = `
  local owner = redis.call('GET', KEYS[1])
  if owner ~= ARGV[1] then return end
  if ARGV[2] ~= '' then
    redis.call('SET', KEYS[2], ARGV[5], 'EX', ARGV[3])
    if ARGV[2] == 'ineligible' and ARGV[4] ~= '' then redis.call('SET', KEYS[3], '1', 'EX', ARGV[3]) end
    if ARGV[2] == 'orderChanged' then
      redis.call('SET', KEYS[4], '1', 'EX', ARGV[3])
      redis.call('SET', KEYS[5], '1', 'EX', ARGV[3])
    end
  else
    redis.call('DEL', KEYS[2])
  end
  redis.call('DEL', KEYS[1])
`;

// Record acceptance before releasing the reservation. Preserve edits made in another tab,
// and require the citizen to check them again in the next attempt.
const recordAcceptance = `
  if redis.call('GET', KEYS[2]) == ARGV[9] then return 1 end
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[2], ARGV[9], 'EX', ARGV[3])
  redis.call('HSET', KEYS[3], 'journey', ARGV[2], 'answerHash', ARGV[8], 'nextAttempt', ARGV[7], 'receipt', ARGV[9])
  redis.call('EXPIRE', KEYS[3], ARGV[3])
  redis.call('SET', KEYS[5], ARGV[9], 'EX', ARGV[3])
  if redis.call('HGET', KEYS[4], 'attempt') == ARGV[4] then
    if redis.call('HGET', KEYS[4], 'revision') == ARGV[5] then
      redis.call('HDEL', KEYS[4], 'text', 'revision')
    else
      redis.call('HSET', KEYS[4], 'revision', ARGV[6])
    end
    redis.call('HSET', KEYS[4], 'attempt', ARGV[7])
    redis.call('EXPIRE', KEYS[4], ARGV[3])
  end
  redis.call('DEL', KEYS[1])
  return 1
`;

export async function getOrderReviewStatus(req: Request, claim: Claim, order: ReviewOrder, checkPending: boolean, version?: string):
  Promise<OrderStatus | 'completed'> {
  const base = prefix(req);
  const party = `${base}:${getNameRequestForReconsideration(claim)}`;
  const keys = [`${party}:completed:${order.id}`, `${party}:unconfirmed:${order.id}`, `${party}:pending:${order.id}`];
  if (version) keys.push(`${base}:ineligible:${version}`);
  const [completed, unconfirmed, pending, ineligible] = await app.locals.draftStoreClient.mget(...keys);
  if (completed) return acceptedReview(completed) ?? 'completed';
  if (unconfirmed) return 'orderChanged';
  if (pending && (checkPending || order.reviewedByParty)) {
    const {revision}: PendingReview = JSON.parse(pending);
    const status = await new ReviewSubmission(req, revision).status(claim, order);
    if (typeof status === 'object' && !isAcceptedReview(status)) return 'ineligible';
    if (status) return status;
  }
  if (order.reviewedByParty) return 'completed';
  if (ineligible) return 'ineligible';
}

interface PendingReview {
  owner: string;
  field: ReviewField;
  order: string;
  attempt: string;
  journey: ReviewJourney;
  revision: string;
  previousDocument: string;
  deadline?: number;
  answerHash: string;
}

// A session can replay this owner-checked Redis write after an outage. It contains
// the answer hash from the reservation, never the citizen's text or a CCD request.
export interface DeferredReviewOutcome {
  pending: PendingReview;
  version?: string;
  reason?: ReconsiderationRejectionReason | 'orderChanged';
  applicationReference?: string;
  returnedOrder?: string;
}

async function writeReviewOutcome(base: string, outcome: DeferredReviewOutcome): Promise<void> {
  const {pending, reason, version, applicationReference, returnedOrder} = outcome;
  const party = `${base}:${pending.field}`;
  const receipt = reason === 'ineligible' ? 'rejected:' + JSON.stringify({applicationReference, order: pending.order, field: pending.field}) : reason;
  await app.locals.draftStoreClient.eval(recordOutcome, 5,
    `${party}:pending:${pending.order}`, `${base}:${pending.revision}`, `${base}:ineligible:${version}`,
    `${party}:unconfirmed:${pending.order}`, `${party}:unconfirmed:${returnedOrder}`,
    JSON.stringify(pending), reason ?? '', ttl(), version ?? '', receipt ?? '');
}

export async function recoverReviewOutcomes(req: AppRequest): Promise<void> {
  const base = prefix(req);
  const deferred = req.session.deferredReviewOutcomes?.[base];
  if (!deferred) return;
  for (const [owner, outcome] of Object.entries(deferred)) {
    try {
      await writeReviewOutcome(base, outcome);
      delete deferred[owner];
    } catch (error) {
      logger.warn('Could not restore the review submission outcome', error);
    }
  }
  if (!Object.keys(deferred).length) delete req.session.deferredReviewOutcomes[base];
}

function reviewDocumentUrl(claim: Claim, field: ReviewField): string {
  const document = field === 'requestForReviewClaimant' ? claim?.caseProgression?.requestForReconsiderationDocument
    : claim?.caseProgression?.requestForReconsiderationDocumentRes;
  const link = document?.documentLink;
  return (link?.document_url || link?.document_binary_url || '').replace(/\/binary$/, '');
}

function newDocumentId(claim: Claim, pending: PendingReview): string | undefined {
  const url = reviewDocumentUrl(claim, pending.field);
  const id = url && documentIdExtractor(url + '/binary');
  const oldId = pending.previousDocument && documentIdExtractor(pending.previousDocument + '/binary');
  return id && id !== oldId ? id : undefined;
}

export class ReviewSubmission {
  private readonly base: string;
  private pending: PendingReview;

  constructor(private readonly req: Request, private readonly revision: string) {
    this.base = prefix(req);
  }

  private pendingKey() {
    return `${this.base}:${this.pending.field}:pending:${this.pending.order}`;
  }

  async status(latest?: Claim, order?: ReviewOrder): Promise<ReviewSubmissionStatus> {
    const receipt = await app.locals.draftStoreClient.get(`${this.base}:${this.revision}`);
    const accepted = acceptedReview(receipt, this.revision);
    if (accepted) {
      if (latest && accepted.field && accepted.field !== getNameRequestForReconsideration(latest)) return;
      return accepted;
    }
    if (receipt?.startsWith('rejected:')) {
      const rejected: RejectedReview = JSON.parse(receipt.slice('rejected:'.length));
      if (latest && rejected.field !== getNameRequestForReconsideration(latest)) return;
      if (latest && rejected.order !== order?.id) {
        const party = `${this.base}:${rejected.field}`;
        if (await app.locals.draftStoreClient.exists(`${party}:completed:${rejected.order}`, `${party}:unconfirmed:${rejected.order}`, `${party}:pending:${rejected.order}`)) return 'unknown';
      }
      return rejected;
    }
    // Older rejections have no order reference. Isolate their applications from newer orders.
    if (receipt === 'ineligible') return {applicationReference: hashAnswer('rejected:' + this.revision)};
    if (receipt === 'delayed' || receipt === 'unknown' || receipt === 'orderChanged') return receipt;
    if (!receipt) return;
    // A second tab can submit different text while the first write is pending.
    // Its receipt must never confirm text from the first tab.
    const waiting = receipt.startsWith('waiting:');
    const record = waiting ? receipt.slice('waiting:'.length) : receipt;
    const pending: PendingReview = JSON.parse(record);
    if (waiting && await app.locals.draftStoreClient.get(`${this.base}:${pending.revision}`) !== record) return;
    if (latest && pending.order === order?.id && pending.field === getNameRequestForReconsideration(latest)) {
      const text = pending.field === 'requestForReviewClaimant' ? latest.requestForReviewCommentsClaimant : latest.requestForReviewCommentsDefendant;
      if (typeof text === 'string' && hashAnswer(text) === pending.answerHash && newDocumentId(latest, pending)) {
        const submission = waiting ? new ReviewSubmission(this.req, pending.revision) : this;
        submission.pending = pending;
        await submission.accept(latest);
        if (waiting) return;
        // Another request may have settled the same reservation meanwhile.
        return this.status();
      }
    }
    return 'pending';
  }

  async reserve(draft: {field: ReviewField; attempt: string; text: string; journey: ReviewJourney}, latest: Claim, order: ReviewOrder, version: string):
    Promise<AcceptedReview | 'reserved' | 'ineligible' | 'stale' | 'pending' | 'orderChanged' | 'unavailable'> {
    const {field, attempt, text, journey} = draft;
    this.pending = {owner: randomUUID(), field, order: order.id, revision: this.revision, attempt, journey,
      previousDocument: reviewDocumentUrl(latest, field), answerHash: hashAnswer(text), deadline: order.deadline};
    try {
      const result = await app.locals.draftStoreClient.eval(reserve, 6,
        this.pendingKey(), `${this.base}:${this.revision}`, `${this.base}:${field}:completed:${order.id}`,
        `${this.base}:ineligible:${version}`, `${this.base}:${field}`, `${this.base}:${field}:unconfirmed:${order.id}`,
        JSON.stringify(this.pending), ttl(), version ?? '', this.revision, attempt);
      return acceptedReview(result, this.revision) ?? result;
    } catch (error) {
      logger.warn('Could not confirm the review submission reservation', error);
      // Redis may have applied the reservation. No CCD call has started here.
      try {
        await this.recordOutcome({reason: 'delayed'});
      } catch {
        await recoverReviewOutcomes(this.req as AppRequest);
      }
      return 'unavailable';
    }
  }

  async recordOutcome(outcome: Omit<DeferredReviewOutcome, 'pending'>): Promise<void> {
    const record = {...outcome, pending: this.pending};
    try {
      await writeReviewOutcome(this.base, record);
    } catch (error) {
      const {session} = this.req as AppRequest;
      session.deferredReviewOutcomes ??= {};
      (session.deferredReviewOutcomes[this.base] ??= {})[this.pending.owner] = record;
      throw error;
    }
  }

  confirmation(claim: Claim): AcceptedReview {
    const {field, journey, order, deadline} = this.pending;
    const returnedOrder = claim && getReviewOrder(claim);
    const deadlineTime = returnedOrder?.id === order ? returnedOrder.deadline ?? deadline : deadline;
    return {
      acceptedJourney: journey, revision: this.revision, field,
      documentId: newDocumentId(claim, this.pending),
      deadline: Number.isFinite(deadlineTime) ? new Date(deadlineTime).toISOString().slice(0, 10) : undefined,
    };
  }

  async accept(claim: Claim): Promise<boolean> {
    const {field, attempt, journey} = this.pending;
    const key = `${this.base}:${field}`;
    const receipt = 'accepted:' + JSON.stringify(this.confirmation(claim));
    const write = () => app.locals.draftStoreClient.eval(recordAcceptance, 5,
      this.pendingKey(), `${this.base}:${this.revision}`, `${key}:accepted:${this.pending.order}:${attempt}`, key,
      `${key}:completed:${this.pending.order}`, JSON.stringify(this.pending), journey, ttl(), attempt, this.revision,
      randomUUID(), randomUUID(), this.pending.answerHash, receipt);
    try {
      return !!await write();
    } catch (error) {
      logger.warn('Retrying the receipt write for a confirmed review submission', error);
      return !!await write();
    }
  }
}
