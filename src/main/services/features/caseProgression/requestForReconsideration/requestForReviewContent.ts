import {Claim} from 'models/claim';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {CaseRole} from 'form/models/caseRoles';
import {
  FinaliseYourTrialSectionBuilder,
} from 'models/caseProgression/trialArrangements/finaliseYourTrialSectionBuilder';
import {ClaimSummarySection} from 'form/models/claimSummarySection';
import {formatDateToFullDate} from 'common/utils/dateUtils';
import {caseNumberPrettify, documentIdExtractor} from 'common/utils/stringUtils';
import {currencyFormatWithNoTrailingZeros} from 'common/utils/currencyFormat';
import {CASE_DOCUMENT_VIEW_URL, REQUEST_FOR_RECONSIDERATION_CANCEL_URL} from 'routes/urls';
import type {AcceptedReview} from './reviewSubmission';
import {t} from 'i18next';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';

export const getRequestForReviewContent = (claim: Claim, claimId: string) => {
  const claimantOrDefendant = getClaimantOrDefendant(claim);

  return new PageSectionBuilder()
    .addMicroText('PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MICRO_TEXT')
    .addMainTitle('PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.MAIN_TITLE')
    .addLeadParagraph('COMMON.CASE_NUMBER_PARAM', {claimId:caseNumberPrettify(claimId)}, 'govuk-!-margin-bottom-1')
    .addLeadParagraph('COMMON.CLAIM_AMOUNT_WITH_VALUE', {claimAmount: currencyFormatWithNoTrailingZeros(claim.totalClaimAmount)})
    .addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.REQUEST_FOR_REVIEW.PARAGRAPH', {claimantOrDefendant: claimantOrDefendant})
    .build();
};

export const getReviewCancelUrl = (claimId: string, token: string): string => {
  const url = constructResponseUrlWithIdParams(claimId, REQUEST_FOR_RECONSIDERATION_CANCEL_URL).replace(':propertyName', 'caseProgression');
  return url + '?draftToken=' + encodeURIComponent(token);
};

export const getButtonContent = (claimId: string, token: string) => new PageSectionBuilder()
  .addButtonWithCancelLink('COMMON.BUTTONS.CONTINUE', '', false, getReviewCancelUrl(claimId, token))
  .build();

export const getClaimantOrDefendant = (claim: Claim) => {
  return claim.caseRole == CaseRole.CLAIMANT ? claim.getDefendantFullName() : claim.getClaimantFullName();
};

export const getNameRequestForReconsideration = (claim: Claim) => {
  return claim.caseRole == CaseRole.CLAIMANT ? 'requestForReviewClaimant' : 'requestForReviewDefendant';
};

export function getConfirmationPageSection(claim: Claim, lang: string, redirectUrl: string, deadline = claim.caseProgression?.requestForReconsiderationDeadline): ClaimSummarySection[] {
  const title = 'PAGES.REQUEST_FOR_RECONSIDERATION.CONFIRMATION.WHAT_HAPPENS_NEXT';
  const section = new FinaliseYourTrialSectionBuilder().addMainTitle(title);
  if (deadline && Number.isFinite(new Date(deadline).getTime())) {
    section.addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.CONFIRMATION.PARAGRAPH_1', {
      claimantOrDefendant: getClaimantOrDefendant(claim), date: formatDateToFullDate(deadline, lang),
    });
  }
  return section
    .addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.CONFIRMATION.PARAGRAPH_2')
    .addParagraph('PAGES.REQUEST_FOR_RECONSIDERATION.CONFIRMATION.PARAGRAPH_3')
    .addButton(t('COMMON.BUTTONS.CLOSE_AND_RETURN_TO_CASE_OVERVIEW', {lng:lang}), constructResponseUrlWithIdParams(claim.id, redirectUrl))
    .build();
}

export const getRequestForReconsiderationConfirmationContent = getConfirmationPageSection;

export function getReviewConfirmationViewData(claimId: string, claim: Claim, lang: string, dashboardUrl: string, receipt?: AcceptedReview) {
  let deadline = claim.caseProgression?.requestForReconsiderationDeadline;
  let documentId: string;
  if (receipt) {
    deadline = receipt.deadline ? new Date(receipt.deadline + 'T00:00:00') : null;
    documentId = receipt.documentId;
  } else {
    documentId = documentIdExtractor(getRequestForReconsiderationDocumentForConfirmation(claim));
  }
  return {
    confirmationContents: getConfirmationPageSection(claim, lang, dashboardUrl, deadline),
    requestForReconsiderationDoc: documentId && CASE_DOCUMENT_VIEW_URL.replace(':id', claimId).replace(':documentId', documentId),
    noCrumbs: true,
  };
}

export function getRequestForReconsiderationDocumentForConfirmation (claim: Claim) {
  if (claim.isClaimant()) {
    return claim?.caseProgression?.requestForReconsiderationDocument?.documentLink?.document_binary_url;
  } else {
    return claim?.caseProgression?.requestForReconsiderationDocumentRes?.documentLink?.document_binary_url;
  }
}
