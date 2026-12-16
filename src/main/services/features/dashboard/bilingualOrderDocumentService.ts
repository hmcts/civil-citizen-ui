import {Claim} from 'models/claim';
import {ClaimBilingualLanguagePreference} from 'models/claimBilingualLanguagePreference';
import {DocumentType} from 'models/document/documentType';
import {getSystemGeneratedCaseDocumentIdByType} from 'models/document/systemGeneratedCaseDocuments';
import {documentIdExtractor} from 'common/utils/stringUtils';
import {CaseProgressionHearingDocuments} from 'models/caseProgression/caseProgressionHearing';

/**
 * OCCC-827: pick the document id a party should open for SDO / final order / hearing notice.
 * ENGLISH → EN, WELSH → CY, BOTH → stitched bilingual (EN then CY).
 * Returns undefined when the preferred document is not yet available (awaiting translation / stitch).
 */
export type OrderDocumentKind = 'SDO' | 'FINAL_ORDER' | 'HEARING_NOTICE';

const partyLanguage = (claim: Claim, isClaimant: boolean): ClaimBilingualLanguagePreference => {
  if (isClaimant) {
    return claim.claimantBilingualLanguagePreference ?? ClaimBilingualLanguagePreference.ENGLISH;
  }
  const defendantLanguage = claim.respondent1LiPResponse?.respondent1ResponseLanguage;
  if (defendantLanguage === 'WELSH') {
    return ClaimBilingualLanguagePreference.WELSH;
  }
  if (defendantLanguage === 'BOTH') {
    return ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;
  }
  return ClaimBilingualLanguagePreference.ENGLISH;
};

const documentTypeFor = (kind: OrderDocumentKind, language: ClaimBilingualLanguagePreference): DocumentType => {
  if (kind === 'SDO') {
    switch (language) {
      case ClaimBilingualLanguagePreference.WELSH:
        return DocumentType.SDO_TRANSLATED_DOCUMENT;
      case ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH:
        return DocumentType.SDO_BILINGUAL_DOCUMENT;
      default:
        return DocumentType.SDO_ORDER;
    }
  }
  if (kind === 'HEARING_NOTICE') {
    switch (language) {
      case ClaimBilingualLanguagePreference.WELSH:
        return DocumentType.TRANSLATED_HEARING_NOTICE;
      case ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH:
        return DocumentType.HEARING_NOTICE_BILINGUAL_DOCUMENT;
      default:
        return DocumentType.HEARING_FORM;
    }
  }
  switch (language) {
    case ClaimBilingualLanguagePreference.WELSH:
      return DocumentType.FINAL_ORDER_TRANSLATED_DOCUMENT;
    case ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH:
      return DocumentType.FINAL_ORDER_BILINGUAL_DOCUMENT;
    default:
      return DocumentType.JUDGE_FINAL_ORDER;
  }
};

const idFromBinaryUrl = (binaryUrl?: string): string | undefined =>
  binaryUrl ? documentIdExtractor(binaryUrl) : undefined;

const idFromCollection = (
  collection: CaseProgressionHearingDocuments[] | undefined,
  documentType: DocumentType,
  fallbackTypes: DocumentType[] = [],
): string | undefined => {
  if (!collection?.length) {
    return undefined;
  }
  const types = new Set([documentType, ...fallbackTypes]);
  const match = [...collection]
    .reverse()
    .find((doc) => types.has(doc?.value?.documentType as DocumentType));
  return idFromBinaryUrl(match?.value?.documentLink?.document_binary_url);
};

const idFromCollectionFirst = (
  collection: CaseProgressionHearingDocuments[] | undefined,
): string | undefined =>
  idFromBinaryUrl(collection?.[0]?.value?.documentLink?.document_binary_url);

export const partyPrefersTranslatedOrBilingualOrder = (
  claim: Claim,
  isClaimant: boolean,
  welshEnabled = true,
): boolean => {
  if (!welshEnabled) {
    return false;
  }
  const language = partyLanguage(claim, isClaimant);
  return language === ClaimBilingualLanguagePreference.WELSH
    || language === ClaimBilingualLanguagePreference.WELSH_AND_ENGLISH;
};

export const resolveOrderDocumentId = (
  claim: Claim,
  isClaimant: boolean,
  kind: OrderDocumentKind,
  welshEnabled = true,
): string | undefined => {
  const language = welshEnabled
    ? partyLanguage(claim, isClaimant)
    : ClaimBilingualLanguagePreference.ENGLISH;
  const documentType = documentTypeFor(kind, language);

  if (kind === 'SDO') {
    return getSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, documentType);
  }

  if (kind === 'HEARING_NOTICE') {
    if (language === ClaimBilingualLanguagePreference.WELSH) {
      return idFromCollection(
        claim.caseProgressionHearing?.hearingDocumentsWelsh,
        DocumentType.TRANSLATED_HEARING_NOTICE,
        [DocumentType.HEARING_FORM_WELSH],
      ) ?? idFromCollectionFirst(claim.caseProgressionHearing?.hearingDocumentsWelsh);
    }
    return idFromCollection(claim.caseProgressionHearing?.hearingDocuments, documentType)
      ?? (language === ClaimBilingualLanguagePreference.ENGLISH
        ? idFromCollectionFirst(claim.caseProgressionHearing?.hearingDocuments)
        : undefined);
  }

  const collection = claim.caseProgression?.finalOrderDocumentCollection;
  if (collection?.length) {
    const match = [...collection]
      .reverse()
      .find((doc) => doc?.value?.documentType === documentType);
    const fromFinalOrders = match?.value?.documentLink?.document_binary_url
      ? documentIdExtractor(match.value.documentLink.document_binary_url)
      : getSystemGeneratedCaseDocumentIdByType(collection, documentType);
    if (fromFinalOrders) {
      return fromFinalOrders;
    }
  }
  return getSystemGeneratedCaseDocumentIdByType(claim.systemGeneratedCaseDocuments, documentType);
};

const SDO_DOCUMENT_TYPES = new Set<DocumentType>([
  DocumentType.SDO_ORDER,
  DocumentType.SDO_TRANSLATED_DOCUMENT,
  DocumentType.SDO_BILINGUAL_DOCUMENT,
]);

const FINAL_ORDER_DOCUMENT_TYPES = new Set<DocumentType>([
  DocumentType.JUDGE_FINAL_ORDER,
  DocumentType.FINAL_ORDER_TRANSLATED_DOCUMENT,
  DocumentType.FINAL_ORDER_BILINGUAL_DOCUMENT,
]);

const normalizeDocumentRef = (documentRef?: string): string | undefined => {
  if (!documentRef || documentRef === 'awaiting-translation') {
    return undefined;
  }
  return documentRef.includes('/binary')
    ? documentIdExtractor(documentRef)
    : documentRef;
};

const documentRefMatches = (binaryUrl: string | undefined, normalizedId: string): boolean => {
  if (!binaryUrl) {
    return false;
  }
  return documentIdExtractor(binaryUrl) === normalizedId || binaryUrl === normalizedId;
};

/**
 * Identify whether a notification document refers to an SDO or a judge final order
 * by matching its id/url against claim collections (including pre-translation).
 */
export const identifyOrderDocumentKind = (
  claim: Claim,
  notificationDocumentRef?: string,
): OrderDocumentKind | undefined => {
  const normalizedId = normalizeDocumentRef(notificationDocumentRef);
  if (!normalizedId) {
    return undefined;
  }

  const collections = [
    claim.systemGeneratedCaseDocuments,
    claim.caseProgression?.finalOrderDocumentCollection,
    claim.preTranslationDocuments,
  ];

  for (const collection of collections) {
    for (const element of collection ?? []) {
      const type = element?.value?.documentType as DocumentType | undefined;
      const binaryUrl = element?.value?.documentLink?.document_binary_url;
      if (!type || !documentRefMatches(binaryUrl, normalizedId)) {
        continue;
      }
      if (SDO_DOCUMENT_TYPES.has(type)) {
        return 'SDO';
      }
      if (FINAL_ORDER_DOCUMENT_TYPES.has(type)) {
        return 'FINAL_ORDER';
      }
    }
  }
  return undefined;
};

const ENGLISH_TYPES_FOR_KIND: Record<'SDO' | 'FINAL_ORDER', DocumentType> = {
  SDO: DocumentType.SDO_ORDER,
  FINAL_ORDER: DocumentType.JUDGE_FINAL_ORDER,
};

const collectionHasDocumentType = (
  collection: {value?: {documentType?: unknown}}[] | undefined,
  documentType: DocumentType,
): boolean => (collection ?? []).some((element) => element?.value?.documentType === documentType);

/**
 * True when an English document of this kind exists on the claim, including when it is
 * still held in preTranslationDocuments pending Welsh/bilingual release (ignores party language).
 */
const hasEnglishDocumentOfKind = (claim: Claim, kind: 'SDO' | 'FINAL_ORDER'): boolean => {
  if (resolveOrderDocumentId(claim, true, kind, false)) {
    return true;
  }
  const englishType = ENGLISH_TYPES_FOR_KIND[kind];
  return collectionHasDocumentType(claim.preTranslationDocuments, englishType)
    || collectionHasDocumentType(claim.caseProgression?.finalOrderDocumentCollection, englishType)
    || collectionHasDocumentType(claim.systemGeneratedCaseDocuments, englishType);
};

/**
 * True when a final order has been issued but is not viewable yet because it is being
 * translated for a bilingual/Welsh party.
 * Applies to every party on the claim — an English-only party must not be sent to the SDO.
 *
 * Detected from the English final order held in preTranslationDocuments or, when that
 * collection is not visible to the party, from the case being in the final-orders-issued
 * state with no final order released while a party prefers Welsh / both languages.
 */
export const isFinalOrderPendingRelease = (claim: Claim, welshEnabled = true): boolean => {
  if (!welshEnabled) {
    return false;
  }
  if (collectionHasDocumentType(claim.preTranslationDocuments, DocumentType.JUDGE_FINAL_ORDER)) {
    return true;
  }
  const finalOrdersIssued = typeof claim.isAllFinalOrdersIssued === 'function' && claim.isAllFinalOrdersIssued();
  return finalOrdersIssued
    && !hasEnglishDocumentOfKind(claim, 'FINAL_ORDER')
    && (partyPrefersTranslatedOrBilingualOrder(claim, true, welshEnabled)
      || partyPrefersTranslatedOrBilingualOrder(claim, false, welshEnabled));
};

/**
 * Resolve the party's language variant for the specific order document a notification
 * refers to (SDO or final order). Does not substitute a different order on the case.
 *
 * When the notification has no concrete document id yet (e.g. baked
 * `awaiting-translation`), falls back to the latest viewable final order then SDO
 * so a document uploaded after the notification was created can still open (OCCC-827).
 * If an English final order exists — including one held for translation — but the
 * preferred FO language variant does not, do not fall through to SDO (OCCC-647 /
 * notification-identity). That is the bilingual final-order case before CW upload.
 */
export const resolveLanguageVariantForOrderNotification = (
  claim: Claim,
  isClaimant: boolean,
  notificationDocumentRef?: string,
  welshEnabled = true,
): string | undefined => {
  const kind = identifyOrderDocumentKind(claim, notificationDocumentRef);
  if (kind) {
    return resolveOrderDocumentId(claim, isClaimant, kind, welshEnabled);
  }
  const normalized = normalizeDocumentRef(notificationDocumentRef);
  if (normalized) {
    // Concrete id that we could not classify — do not guess another order.
    return undefined;
  }
  const finalOrderId = resolveOrderDocumentId(claim, isClaimant, 'FINAL_ORDER', welshEnabled);
  if (finalOrderId) {
    return finalOrderId;
  }
  if (hasEnglishDocumentOfKind(claim, 'FINAL_ORDER') || isFinalOrderPendingRelease(claim, welshEnabled)) {
    return undefined;
  }
  return resolveOrderDocumentId(claim, isClaimant, 'SDO', welshEnabled);
};
