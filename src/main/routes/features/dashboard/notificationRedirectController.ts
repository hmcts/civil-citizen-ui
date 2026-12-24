import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {RequestHandler, Router} from 'express';
import {
  BUNDLES_URL,
  CASE_DOCUMENT_VIEW_URL, DASHBOARD_CLAIMANT_URL,
  DASHBOARD_NOTIFICATION_REDIRECT,
  DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, DEFENDANT_SUMMARY_URL, QM_VIEW_QUERY_URL, VIEW_ORDERS_AND_NOTICES_URL,
} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {DocumentType} from 'models/document/documentType';
import {getRedirectUrl} from 'services/features/caseProgression/hearingFee/applyHelpFeeSelectionService';
import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo} from 'form/models/yesNo';

import {generateRedisKey, saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {
  buildSystemGeneratedCaseDocumentUrl,
  getLatestSystemGeneratedCaseDocumentIdByType,
} from 'models/document/systemGeneratedCaseDocuments';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getRouteParam, isUsablePathSegment} from 'common/utils/routeParamUtils';
import {Claim, PreTranslationDocumentType} from 'models/claim';
import {
  isFinalOrderPendingRelease,
  partyPrefersTranslatedOrBilingualOrder,
  resolveLanguageVariantForOrderNotification,
  resolveOrderDocumentId,
} from 'services/features/dashboard/bilingualOrderDocumentService';
import {isWelshEnabledForMainCase} from 'app/auth/launchdarkly/launchDarklyClient';

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

const notificationRedirectController = Router();

notificationRedirectController.get(DASHBOARD_NOTIFICATION_REDIRECT, (async function(req, res, next){
  const appRequest = <AppRequest> req;
  const claimId = getRouteParam(req, 'id');

  await civilServiceClient.recordClick(getRouteParam(req, 'notificationId'), appRequest);
  const redirectUrl = await getDashboardNotificationRedirectUrl(getRouteParam(req, 'locationName'), claimId, <AppRequest>req);

  res.redirect(redirectUrl);

}) as RequestHandler);

notificationRedirectController.get(DASHBOARD_NOTIFICATION_REDIRECT_DOCUMENT, (async function(req, res, next){
  const appRequest = <AppRequest> req;
  const claimId = getRouteParam(req, 'id');

  await civilServiceClient.recordClick(getRouteParam(req, 'notificationId'), appRequest);
  const redirectUrl = await getDashboardNotificationRedirectUrl(getRouteParam(req, 'locationName'), claimId, <AppRequest>req);

  res.redirect(redirectUrl);

}) as RequestHandler);

const dashboardUrlForClaim = (claimId: string, isClaimant: boolean): string =>
  constructResponseUrlWithIdParams(claimId, isClaimant ? DASHBOARD_CLAIMANT_URL : DEFENDANT_SUMMARY_URL);

/** Missing document — not a Welsh-translation delay. Shown regardless of the Welsh flag. */
const missingDocumentDashboardUrl = (claimId: string, isClaimant: boolean): string =>
  `${dashboardUrlForClaim(claimId, isClaimant)}?errorDocumentNotAvailable`;

/**
 * OCCC-647 / OCCC-827: Welsh/BOTH parties awaiting a hearing-notice translation get the
 * awaiting-translation banner; English parties get "document not available yet".
 */
const hearingNoticeFallbackDashboardUrl = (
  claimId: string,
  claim: Claim,
  welshEnabled: boolean,
): string => {
  const prefersTranslation = partyPrefersTranslatedOrBilingualOrder(claim, claim.isClaimant(), welshEnabled)
    && claim?.preTranslationDocumentType === PreTranslationDocumentType.HEARING_NOTICE;
  return prefersTranslation
    ? `${dashboardUrlForClaim(claimId, claim.isClaimant())}?errorAwaitingTranslation`
    : missingDocumentDashboardUrl(claimId, claim.isClaimant());
};

async function getDashboardNotificationRedirectUrl(locationName: string, claimId: string, req: AppRequest) : Promise<string> {

  let redirectUrl;
  const claim = await civilServiceClient.retrieveClaimDetails(claimId, req);

  switch(locationName) {
    case 'VIEW_BUNDLE':
      redirectUrl = BUNDLES_URL.replace(':id', claimId);
      break;
    case 'VIEW_ORDERS_AND_NOTICES':
      redirectUrl = VIEW_ORDERS_AND_NOTICES_URL.replace(':id', claimId);
      break;
    case 'QM_VIEW_MESSAGES_URL_CLICK':
      redirectUrl = QM_VIEW_QUERY_URL.replace(':id', claimId);
      break;
    case 'VIEW_HEARING_NOTICE': {
      // OCCC-827: resolve live EN / CY / bilingual on each click (no baked document id).
      // OCCC-647: awaiting-translation only while a hearing notice is in translation for Welsh/BOTH;
      // English (or Welsh with no translation in progress) → document not available.
      const welshEnabled = await isWelshEnabledForMainCase();
      const hearingNoticeFallback = hearingNoticeFallbackDashboardUrl(claimId, claim, welshEnabled);
      const resolvedHearingId = resolveOrderDocumentId(claim, claim.isClaimant(), 'HEARING_NOTICE', welshEnabled);
      if (resolvedHearingId) {
        redirectUrl = buildSystemGeneratedCaseDocumentUrl(claimId, resolvedHearingId, CASE_DOCUMENT_VIEW_URL)
          ?? hearingNoticeFallback;
        break;
      }
      redirectUrl = hearingNoticeFallback;
      break;
    }
    case 'PAY_HEARING_FEE_URL':
      await saveDraftClaim(generateRedisKey(req), claim, true, req.session.user?.id);
      redirectUrl = getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), req);
      break;
    case 'VIEW_FINAL_ORDER': {
      // Preserve the notification's document identity (SDO vs final order) and resolve only
      // that document's language variant. Do not substitute another order on the case.
      // OCCC-647: English missing → not available; Welsh/BOTH → awaiting translation.
      const documentIdFromUrl = getRouteParam(req, 'documentId');
      const welshEnabled = await isWelshEnabledForMainCase();
      const resolvedId = resolveLanguageVariantForOrderNotification(
        claim,
        claim.isClaimant(),
        documentIdFromUrl,
        welshEnabled,
      );
      if (resolvedId) {
        redirectUrl = buildSystemGeneratedCaseDocumentUrl(claimId, resolvedId, CASE_DOCUMENT_VIEW_URL)
          ?? CASE_DOCUMENT_VIEW_URL.replace(':id', claim.id).replace(':documentId', resolvedId);
        break;
      }
      if (documentIdFromUrl === 'awaiting-translation' || !isUsablePathSegment(documentIdFromUrl)) {
        // A final order held for another party's translation is "being translated" for everyone.
        redirectUrl = partyPrefersTranslatedOrBilingualOrder(claim, claim.isClaimant(), welshEnabled)
          || isFinalOrderPendingRelease(claim, welshEnabled)
          ? `${dashboardUrlForClaim(claimId, claim.isClaimant())}?errorAwaitingTranslation`
          : missingDocumentDashboardUrl(claimId, claim.isClaimant());
        break;
      }
      // Known document id but preferred language variant not available yet.
      redirectUrl = partyPrefersTranslatedOrBilingualOrder(claim, claim.isClaimant(), welshEnabled)
        ? `${dashboardUrlForClaim(claimId, claim.isClaimant())}?errorAwaitingTranslation`
        : CASE_DOCUMENT_VIEW_URL.replace(':id', claim.id).replace(':documentId', documentIdFromUrl);
      break;
    }
    case 'VIEW_DECISION_RECONSIDERATION': {
      // The documentId in the link is never the decision: civil-service sends no orderDocument for
      // this notification, so the interpolated id is an unrelated final order or the original SDO.
      // Resolve from the claim instead: decision document, else the latest SDO (new SDO after reconsideration).
      const documentId = getLatestSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, DocumentType.DECISION_MADE_ON_APPLICATIONS)
        || getLatestSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, DocumentType.SDO_ORDER);
      redirectUrl = buildSystemGeneratedCaseDocumentUrl(claim.id || claimId, documentId, CASE_DOCUMENT_VIEW_URL)
        ?? missingDocumentDashboardUrl(claimId, claim.isClaimant());
      break;
    }
  }
  return redirectUrl;
}
export default notificationRedirectController;
