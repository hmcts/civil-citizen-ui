import type {Claim} from 'common/models/claim';
import type {AxiosError} from 'axios';
import type {AppRequest} from 'common/models/AppRequest';
import type {CivilClaimResponse} from 'common/models/civilClaimResponse';
import {CIVIL_SERVICE_SUBMIT_EVENT} from '../civilServiceUrls';
import type {ClaimUpdate, EventDto} from 'models/events/eventDto';
import type {CaseEvent} from 'models/events/caseEvent';
import {assertHasData, assertNonEmpty} from 'client/common/error/eventSubmissionError';
import {
  CallbackError,
  CallbackErrorResponseBody,
  extractCallbackOnlyMessage,
  extractCcdFieldErrors,
  extractCcdFieldMessagesWithoutId,
} from 'client/common/error/callbackError';
import {executeRequest} from 'client/common/civilServiceRequest';
import {normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {CivilServiceTransport, logger} from './transport';
import {convertCaseToClaim} from './claimMapping';

const HTTP_STATUS_UNPROCESSABLE_ENTITY = 422;

const safeSubmitEventErrorBody = (body: unknown): Record<string, unknown> => {
  if (!body || typeof body !== 'object') {
    return {
      responseType: typeof body,
    };
  }

  const bodyRecord = body as Record<string, unknown>;
  const validationErrors = Array.isArray(bodyRecord.errors)
    ? bodyRecord.errors
      .filter((error): error is string => typeof error === 'string')
      .slice(0, 5)
    : undefined;

  return {
    exception: bodyRecord.exception,
    error: bodyRecord.error,
    message: bodyRecord.message,
    validationErrors,
    validationErrorCount: Array.isArray(bodyRecord.errors) ? bodyRecord.errors.length : undefined,
  };
};

export async function submitEvent(
  transport: CivilServiceTransport,
  event: CaseEvent,
  claimId: RouteParam,
  updatedClaim?: ClaimUpdate,
  req?: AppRequest,
  submissionId?: string,
): Promise<Claim> {
  const normalizedClaimId = normalizeRouteParam(claimId);
  const userId = req.session?.user?.id;
  const data: EventDto = {
    event: event,
    caseDataUpdate: updatedClaim,
    ...(submissionId ? {submissionId} : {}),
  };
  assertNonEmpty(userId, 'User id is undefined');
  assertNonEmpty(normalizedClaimId, 'Claim id is undefined');
  const response = await executeRequest(
    () => transport.client.post(
      CIVIL_SERVICE_SUBMIT_EVENT
        .replace(':submitterId', userId)
        .replace(':caseId', normalizedClaimId),
      data,
      transport.getConfig(req),
    ),// nosonar
    (e: unknown) => {
      const err = e as AxiosError;
      const status = err.response?.status;
      const body = err.response?.data as CallbackErrorResponseBody;
      const failure = e instanceof Error ? e : undefined;
      const stackSuffix = failure?.stack ? `\n${failure.stack}` : '';
      logger.error(
        `Submit event failed (event=${event}, claimId=${normalizedClaimId}, status=${status})${stackSuffix}`,
        { body: safeSubmitEventErrorBody(body) },
      );
      // DTSCCI-5282: civil-service returns 422 with the actionable messages preserved.
      // They arrive either as `callbackErrors` (callback/business-rule rejections) or as
      // `details.field_errors` (CCD field-type validation). Surface either so the user sees
      // the message instead of a generic 500 page. Throwing here replaces the axios error
      // that executeRequest would otherwise re-throw.
      if (status === HTTP_STATUS_UNPROCESSABLE_ENTITY) {
        const fieldErrors = extractCcdFieldErrors(body);
        const callbackMessages = [
          ...extractCallbackOnlyMessage(body),
          ...extractCcdFieldMessagesWithoutId(body),
        ];
        if (callbackMessages.length || fieldErrors.length) {
          throw new CallbackError(callbackMessages, fieldErrors);
        }
      }
    },
  );
  assertHasData(response, { action: 'submit event', event });
  const claimResponse = response.data as CivilClaimResponse;
  return convertCaseToClaim(claimResponse);
}
