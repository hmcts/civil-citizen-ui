import config from 'config';
import {DateTime} from 'luxon';
import {Claim} from 'models/claim';
import {DocumentType} from 'models/document/documentType';

function courtTime(value: Date | string): DateTime {
  const zone = 'Europe/London';
  return value instanceof Date ? DateTime.fromJSDate(value, {zone}) : DateTime.fromISO(value, {zone});
}

function getReviewDeadline(claim: Claim): DateTime | undefined {
  const explicit = claim.caseProgression?.requestForReconsiderationDeadline;
  if (explicit) return courtTime(explicit);

  // The CCD callback falls back to seven local calendar days after the latest SDO.
  const documents = claim.systemGeneratedCaseDocuments ?? [];
  const created = documents
    .filter(doc => doc?.value?.documentType === DocumentType.SDO_ORDER && doc.value.createdDatetime)
    .map(doc => courtTime(doc.value.createdDatetime))
    .filter(date => date.isValid);
  return created.length ? DateTime.max(...created).plus({days: 7}) : undefined;
}

export function isReviewClosed(claim: Claim): boolean {
  const allowed = config.get<string[]>('services.civilService.reconsiderationStates');
  if (claim.ccdState && !allowed.includes('*') && !allowed.includes(claim.ccdState)) return true;
  const deadline = getReviewDeadline(claim);
  return deadline?.isValid === true && Date.now() > deadline.toMillis();
}
