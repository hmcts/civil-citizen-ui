import {HTTPError} from '../../../../HttpError';
import {CallbackErrorResponseBody} from './callbackError';

export type ReconsiderationRejectionReason = 'ineligible' | 'delayed' | 'unknown';

export class ReconsiderationRejection extends HTTPError {
  constructor(readonly reason: ReconsiderationRejectionReason) {
    super('Request for reconsideration rejected');
    this.name = 'ReconsiderationRejection';
    this.status = 422;
  }
}

// CCD supplies messages rather than reason codes. Only known eligibility messages
// justify telling a citizen that the review is closed.
const eligibilityMessages = [
  'did not qualify for the event',
  'You can no longer request a reconsideration because the deadline has expired',
  'You can only request a reconsideration for claims of £10,000 or less',
  'You can only request a reconsideration where a Legal Advisor has drawn the SDO',
];

export function getReconsiderationRejectionReason(body?: CallbackErrorResponseBody | string): ReconsiderationRejectionReason {
  const messages = typeof body === 'string' ? [body] : [body?.message, body?.error].concat(body?.callbackErrors ?? []);
  for (const message of messages) {
    if (typeof message !== 'string') {
      continue;
    }
    if (eligibilityMessages.some(reason => message.includes(reason))) {
      return 'ineligible';
    }
    if (message.includes('There is a technical issue causing a delay')) {
      return 'delayed';
    }
  }
  return 'unknown';
}
