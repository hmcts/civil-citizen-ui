import {DateTime} from 'luxon';
import {createHash, randomUUID} from 'crypto';
import {Claim} from 'models/claim';
import {CaseRole} from 'form/models/caseRoles';
import {YesNoUpperCamelCase} from 'form/models/yesNo';
import {DocumentType} from 'models/document/documentType';

export interface ReviewOrder {
  id: string;
  deadline?: number;
  caseVersion: number;
  reviewedByParty: boolean;
}

export function reviewApplicationReference(order: ReviewOrder, fallback?: string): string {
  const identity = order.id || (order.caseVersion ? String(order.caseVersion) : fallback || randomUUID());
  return createHash('sha256').update(identity).digest('hex');
}

function timestamp(value?: Date | string): DateTime {
  // CCD can return a local datetime without an offset. Defer to CCD during the
  // ambiguous summer hour instead of closing a review early.
  return value instanceof Date ? DateTime.fromJSDate(value, {zone: 'utc'})
    : DateTime.fromISO(value ?? '', {zone: 'utc'});
}

export function getReviewOrder(claim: Claim): ReviewOrder {
  const documents = claim.systemGeneratedCaseDocuments ?? (claim.sdoOrderDocument ? [claim.sdoOrderDocument] : []);
  let newest: typeof documents[number];
  let created: DateTime;
  for (const document of documents) {
    if (document?.value?.documentType !== DocumentType.SDO_ORDER) continue;
    const date = timestamp(document.value.createdDatetime);
    if (!newest || (date.isValid && (!created.isValid || date.toMillis() > created.toMillis()))) {
      newest = document;
      created = date;
    }
  }
  const explicit = claim.caseProgression?.requestForReconsiderationDeadline;
  const deadline = explicit != null ? timestamp(explicit) : created?.plus({days: 7});
  const link = newest?.value.documentLink;
  const id = newest?.id || link?.document_url || link?.document_binary_url?.replace(/\/binary$/, '') || created?.toISO() || deadline?.toISO() || '';
  const claimant = claim.caseRole === CaseRole.CLAIMANT;
  const flag = claimant ? claim.orderRequestedForReviewClaimant : claim.orderRequestedForReviewDefendant;
  const review = claimant ? claim.caseProgression?.requestForReconsiderationDocument : claim.caseProgression?.requestForReconsiderationDocumentRes;
  // CCD keeps the party flag when a later SDO replaces the order that was reviewed.
  const reviewedByParty = flag === YesNoUpperCamelCase.YES && timestamp(review?.createdDatetime).toMillis() > created?.toMillis();
  return {id, deadline: deadline?.toMillis(), caseVersion: timestamp(claim.lastModifiedDate).toMillis() || 0, reviewedByParty};
}
