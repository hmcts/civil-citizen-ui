import {CallbackError, CallbackErrorResponseBody} from './callbackError';
import {HTTPError} from '../../../../HttpError';

export class ReviewUnavailableError extends HTTPError {
  status = 422;
}

// A field error can be corrected, and the business-process callback can ask
// the citizen to try later. Neither closes the review window.
export function reconsiderationRejection(body?: CallbackErrorResponseBody | string): HTTPError {
  const data = typeof body === 'string' ? undefined : body;
  const nonblank = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
  const callbacks = Array.isArray(data?.callbackErrors) ? data.callbackErrors.filter(nonblank) : [];
  const fields = data?.details?.field_errors;
  const messages = Array.isArray(fields) ? fields.map(field => field?.message).filter(nonblank) : [];
  if (messages.length) return new CallbackError([...callbacks, ...messages]);

  const reasons = [...callbacks, typeof body === 'string' ? body : data?.message, data?.error].filter(nonblank)
    .filter(reason => reason !== 'Unprocessable Entity' && reason !== 'Unable to proceed because there are one or more callback Errors or Warnings');
  if (reasons.length && reasons.every(reason => reason.startsWith('There is a technical issue causing a delay.'))) {
    return new CallbackError([reasons[0]]);
  }
  return new ReviewUnavailableError();
}
