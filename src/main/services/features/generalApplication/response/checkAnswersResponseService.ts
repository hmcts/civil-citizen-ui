import {YesNo} from 'common/form/models/yesNo';
import { ProposedPaymentPlanOption } from 'common/models/generalApplication/response/acceptDefendantOffer';
import { GaResponse } from 'common/models/generalApplication/response/gaResponse';
import { UnavailableDateType } from 'common/models/generalApplication/unavailableDatesGaHearing';
import { CSS_CLASS_SUMMARY_LIST_KEY, SummaryRow, summaryRow, summaryRowHtml, summaryRowWithTextValue } from 'common/models/summaryList/summaryList';
import { formatDateSlash, formatDateToFullDate } from 'common/utils/dateUtils';
import {constructResponseUrlWithIdAndAppIdParams} from 'common/utils/urlFormatter';
import { t } from 'i18next';
import {
  GA_ACCEPT_DEFENDANT_OFFER_URL,
  GA_AGREE_TO_ORDER_URL,
  GA_RESPONDENT_AGREEMENT_URL,
  GA_RESPONDENT_WANT_TO_UPLOAD_DOCUMENT_URL,
  GA_RESPONSE_HEARING_ARRANGEMENT_URL,
  GA_RESPONSE_HEARING_CONTACT_DETAILS_URL,
  GA_RESPONSE_HEARING_SUPPORT_URL,
  GA_RESPONSE_UNAVAILABLE_HEARING_DATES_URL,
  GA_UNAVAILABILITY_RESPONSE_CONFIRMATION_URL,
} from 'routes/features/generalApplication/urls';
import {escapeHtml} from 'common/utils/escapeHtml';

export const getSummarySections = (claimId: string, appId: string, gaResponse: GaResponse, lng: string): SummaryRow[] => {

  const acceptOfferSection = (): SummaryRow[] => {

    const acceptOffer = gaResponse?.acceptDefendantOffer;

    const proposedInstallmentsHtml = (): string =>
      [listItemCaption('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.PROPOSED_INSTALMENTS', CSS_CLASS_SUMMARY_LIST_KEY),
        listItem(`£${acceptOffer?.amountPerMonth}`),
        listItemCaption('PAGES.GENERAL_APPLICATION.ACCEPT_DEFENDANT_OFFER.WHY_NOT_ACCEPT', CSS_CLASS_SUMMARY_LIST_KEY),
        listItem(acceptOffer?.reasonProposedInstalment),
      ].join('');

    const proposedBySetDateHtml = (): string =>
      [listItemCaption('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.PROPOSED_SET_DATE', CSS_CLASS_SUMMARY_LIST_KEY),
        listItem(formatDateSlash(acceptOffer?.proposedSetDate)),
        listItemCaption('PAGES.GENERAL_APPLICATION.ACCEPT_DEFENDANT_OFFER.WHY_NOT_ACCEPT', CSS_CLASS_SUMMARY_LIST_KEY),
        listItem(acceptOffer?.reasonProposedSetDate),
      ].join('');

    const proposedPaymentPlanHtml = (): string =>
      (acceptOffer?.type === ProposedPaymentPlanOption.ACCEPT_INSTALMENTS) ? proposedInstallmentsHtml() : proposedBySetDateHtml();

    return [
      formattedRow('PAGES.GENERAL_APPLICATION.ACCEPT_DEFENDANT_OFFER.TITLE',
        acceptOffer?.option,
        yesNoFormatter2,
        constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_ACCEPT_DEFENDANT_OFFER_URL)),
      (acceptOffer?.option === YesNo.NO)
        ? rowHtml('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.PROPOSED_PAYMENT_PLAN',
          `<ul class="no-list-style">${proposedPaymentPlanHtml()}</ul>`,
          constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_ACCEPT_DEFENDANT_OFFER_URL))
        : undefined,
    ];
  };

  const agreeToOrderSection = (): SummaryRow[] =>
    [formattedRow('PAGES.GENERAL_APPLICATION.AGREE_TO_ORDER.TITLE',
      gaResponse?.agreeToOrder,
      yesNoFormatter4,
      constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_AGREE_TO_ORDER_URL))];

  const respondentAgreementSection = (): SummaryRow[] =>
    [formattedHtmlRow('PAGES.GENERAL_APPLICATION.RESPONDENT_AGREEMENT.TITLE',
      gaResponse?.respondentAgreement,
      ra => (ra?.option === YesNo.YES)
        ? escapeHtml(yesNoFormatter2(ra?.option as YesNo))
        : `${escapeHtml(yesNoFormatter2(ra?.option as YesNo))}<br/>${escapeHtml(ra?.reasonForDisagreement)}`,
      constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONDENT_AGREEMENT_URL))];

  const hearingArrangementSections = (): SummaryRow[] => {
    const hearingArrangement = gaResponse?.hearingArrangement;
    const hearingArrangementUrl = constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONSE_HEARING_ARRANGEMENT_URL);
    return [
      formattedRow('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.CHOOSE_PREFERRED_TYPE',
        hearingArrangement?.option,
        value => t(`PAGES.GENERAL_APPLICATION.APPLICATION_HEARING_ARRANGEMENTS.HEARING_TYPE.${value}`, {lng}),
        hearingArrangementUrl),
      rowWithTextValue('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.WHY_PREFER',
        hearingArrangement?.reasonForPreferredHearingType,
        hearingArrangementUrl),
      formattedRow('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.PREFERRED_LOCATION',
        hearingArrangement?.courtLocation,
        location => location.split(' - ')[0],
        hearingArrangementUrl),
    ];
  };
  const addDocumentUploadRow = (): SummaryRow[] => {
    const wantToUploadDocuments = gaResponse?.wantToUploadDocuments;
    const changeLabel = (): string => t('COMMON.BUTTONS.CHANGE', {lng});
    const rows: SummaryRow[] = [];
    if (wantToUploadDocuments) {
      const href = `${constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONDENT_WANT_TO_UPLOAD_DOCUMENT_URL)}`;
      let rowValue: string;
      if (wantToUploadDocuments === YesNo.YES) {
        rowValue = `<p class="govuk-border-colour-border-bottom-1 govuk-!-padding-bottom-2 govuk-!-margin-top-0">${escapeHtml(t('COMMON.VARIATION_2.YES', {lng}))}</p>`;
        rowValue += '<ul class="no-list-style">';
        gaResponse.uploadEvidenceDocuments.forEach(uploadGAFile => {
          rowValue += `<li>${escapeHtml(uploadGAFile.caseDocument.documentName)}</li>`;
        });
        rowValue += '</ul>';
      } else {
        rowValue = escapeHtml(t('COMMON.VARIATION_2.NO', {lng}));
      }
      rows.push(
        summaryRowHtml(t('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.UPLOAD_DOCUMENTS_RESPONSE', {lng}), rowValue, href, changeLabel()),
      );
    }
    return rows;
  };

  const contactDetailsSections = (): SummaryRow[] => {
    const contactDetails = gaResponse?.hearingContactDetails;
    const telephoneRow = row('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.PREFERRED_TELEPHONE',
      contactDetails?.telephoneNumber,
      GA_RESPONSE_HEARING_CONTACT_DETAILS_URL);
    if (telephoneRow) {
      telephoneRow.ccdFieldId = 'HearingDetailsTelephoneNumber';
    }
    const emailRow = row('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.PREFERRED_EMAIL',
      contactDetails?.emailAddress,
      constructResponseUrlWithIdAndAppIdParams(claimId, appId, GA_RESPONSE_HEARING_CONTACT_DETAILS_URL));
    if (emailRow) {
      emailRow.ccdFieldId = 'HearingDetailsEmailID';
    }
    return [telephoneRow, emailRow];
  };

  const unavailableDatesSection = (): SummaryRow[] => {
    const rows: SummaryRow[] = [];
    const unavailableDates = gaResponse?.unavailableDatesHearing?.items;
    rows.push(
      row('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.UNAVAILABLE_DATES',
        t(`COMMON.VARIATION_8.${gaResponse.hasUnavailableDatesHearing.toUpperCase()}`, {lng}),
        GA_UNAVAILABILITY_RESPONSE_CONFIRMATION_URL,
      ));
    if (unavailableDates?.length > 0) {
      const unavailableDatesHtml = unavailableDates
        .map(({type, from, until}) => (type === UnavailableDateType.SINGLE_DATE)
          ? listItem(formatDateToFullDate(from, lng))
          : listItem(`${formatDateToFullDate(from, lng)} - ${formatDateToFullDate(until, lng)}`))
        .join('');
      rows.push(rowHtml('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER_RESPONSE.DATES_CANNOT_ATTEND',
        `<ul class="no-list-style">${unavailableDatesHtml}</ul>`,
        GA_RESPONSE_UNAVAILABLE_HEARING_DATES_URL,
      ));
    }
    return rows;
  };

  const hearingSupportSection = (): SummaryRow[] => {
    const hearingSupport = gaResponse?.hearingSupport;
    if (!hearingSupport) return [];

    const supportOptions = [
      { selected: hearingSupport.stepFreeAccess?.selected, text: 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.SUPPORT.STEP_FREE_ACCESS' },
      { selected: hearingSupport.hearingLoop?.selected, text: 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.SUPPORT.HEARING_LOOP' },
      { selected: hearingSupport.signLanguageInterpreter?.selected, text: 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.SUPPORT.SIGN_LANGUAGE_INTERPRETER', content: hearingSupport.signLanguageInterpreter?.content },
      { selected: hearingSupport.languageInterpreter?.selected, text: 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.SUPPORT.LANGUAGE_INTERPRETER', content: hearingSupport.languageInterpreter?.content },
      { selected: hearingSupport.otherSupport?.selected, text: 'PAGES.GENERAL_APPLICATION.HEARING_SUPPORT.SUPPORT.OTHER', content: hearingSupport.otherSupport?.content },
    ];

    const selectedHtml = supportOptions
      .filter(option => option.selected)
      .map(option => {
        const contentSuffix = option.content ? ` - '${escapeHtml(option.content)}'` : '';
        return `<li>${escapeHtml(t(option.text, { lng }))}${contentSuffix}</li>`;
      })
      .join('');
    const noSupport = escapeHtml(yesNoFormatter(YesNo.NO));
    const resultHtml = selectedHtml ? `<ul class="no-list-style">${selectedHtml}</ul>` : noSupport;

    return [rowHtml('PAGES.GENERAL_APPLICATION.CHECK_YOUR_ANSWER.NEED_ADJUSTMENTS', resultHtml, GA_RESPONSE_HEARING_SUPPORT_URL)];
  };

  const row = (title: string, value: string, url: string): SummaryRow | undefined => formattedRow(title, value, f => f, url);

  const rowHtml = (title: string, value: string, url: string): SummaryRow | undefined => formattedHtmlRow(title, value, f => f, url);

  const rowWithTextValue = (title: string, value: string | undefined, url: string): SummaryRow | undefined =>
    value
      ? summaryRowWithTextValue(
        t(title, {lng}),
        value,
        constructResponseUrlWithIdAndAppIdParams(claimId, appId, url),
        t('COMMON.BUTTONS.CHANGE', {lng}))
      : undefined;

  const formattedRow = <T>(title: string, value: T, formatter: ((v: T) => string), url: string): SummaryRow | undefined =>
    value
      ? summaryRow(
        t(title, {lng}),
        formatter(value),
        constructResponseUrlWithIdAndAppIdParams(claimId, appId, url),
        t('COMMON.BUTTONS.CHANGE', {lng}))
      : undefined;

  const formattedHtmlRow = <T>(title: string, value: T, formatter: ((v: T) => string), url: string): SummaryRow | undefined =>
    value
      ? summaryRowHtml(
        t(title, {lng}),
        formatter(value),
        constructResponseUrlWithIdAndAppIdParams(claimId, appId, url),
        t('COMMON.BUTTONS.CHANGE', {lng}))
      : undefined;

  const listItem = (value: string) => `<li>${escapeHtml(value)}</li>`;

  const listItemCaption = (caption: string, cssClass?: string) => {
    const classAttribute = cssClass ? ` class="${cssClass}"` : '';
    return `<li${classAttribute}>${escapeHtml(t(caption, {lng}))}</li>`;
  };

  const yesNoFormatter = (yesNo: YesNo): string => t(`COMMON.VARIATION.${yesNo.toUpperCase()}`, {lng});

  const yesNoFormatter2 = (yesNo: YesNo): string => t(`COMMON.VARIATION_2.${yesNo.toUpperCase()}`, {lng});

  const yesNoFormatter4 = (yesNo: YesNo): string => t(`COMMON.VARIATION_4.${yesNo.toUpperCase()}`, {lng});

  return [
    agreeToOrderSection,
    acceptOfferSection,
    respondentAgreementSection,
    addDocumentUploadRow,
    hearingArrangementSections,
    contactDetailsSections,
    unavailableDatesSection,
    hearingSupportSection,
  ].flatMap(f => f())
    .filter(s => !!s);
};
