import config from 'config';
import {DateTime} from 'luxon';
import {Claim} from 'models/claim';

function courtTime(value: Date | string): DateTime {
  const zone = 'Europe/London';
  return value instanceof Date ? DateTime.fromJSDate(value, {zone}) : DateTime.fromISO(value, {zone});
}

export function isReviewClosed(claim: Claim): boolean {
  const allowed = config.get<string[]>('services.civilService.reconsiderationStates');
  if (claim.ccdState && !allowed.includes('*') && !allowed.includes(claim.ccdState)) return true;
  const deadline = claim.caseProgression?.requestForReconsiderationDeadline;
  return !!deadline && Date.now() > courtTime(deadline).toMillis();
}
