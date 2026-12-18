import {Claim} from 'common/models/claim';
import {SummaryRow, summaryRow} from 'common/models/summaryList/summaryList';
import {t} from 'i18next';
import {formatDateToFullDate} from 'common/utils/dateUtils';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {BREATHING_SPACE_LIFT_URL} from 'routes/features/dashboard/urls';

export const getSummaryRows = (claimId: string, claim: Claim, lang: string): SummaryRow[] => {
  const liftBreathing = claim.breathingSpace?.liftBreathing;
  const changeUrl = constructResponseUrlWithIdParams(claimId, BREATHING_SPACE_LIFT_URL);
  const changeLabel = t('COMMON.BUTTONS.CHANGE', {lng: lang});
  const expectedEnd = liftBreathing?.expectedEnd ? formatDateToFullDate(new Date(liftBreathing.expectedEnd), lang) : '';

  return [
    summaryRow(
      t('PAGES.BREATHING_SPACE.LIFT.WHEN_END', {lng: lang}),
      expectedEnd,
      changeUrl,
      changeLabel,
    ),
    summaryRow(
      t('PAGES.BREATHING_SPACE.LIFT.WHY_LIFTED', {lng: lang}),
      liftBreathing?.reasonToLift || '',
      changeUrl,
      changeLabel,
    ),
  ];
};
