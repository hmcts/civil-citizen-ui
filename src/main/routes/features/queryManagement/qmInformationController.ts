import {RequestHandler, Response, Router} from 'express';
import {
  BACK_URL,
  QM_FOLLOW_UP_URL,
  QM_INFORMATION_URL,
  QM_VIEW_QUERY_URL,
  CCJ_PAID_AMOUNT_URL,
  DATE_PAID_URL,
  QUERY_MANAGEMENT_CREATE_QUERY,
  UPLOAD_YOUR_DOCUMENTS_URL,
  BILINGUAL_LANGUAGE_PREFERENCE_URL,
  QM_SHARE_QUERY_CONFIRMATION,
} from 'routes/urls';

import {
  QualifyingQuestionTypeOption,
  WhatToDoTypeOption,
} from 'form/models/queryManagement/queryManagement';
import {
  getCancelUrl,
  getCaption,
} from 'services/features/queryManagement/queryManagementService';
import {PageSectionBuilder} from 'common/utils/pageSectionBuilder';
import {ClaimSummarySection} from 'form/models/claimSummarySection';
import {
  attachmentOfEarningsOrderUrl,
  checkCivilFeesListFullListUrl,
  checkCivilFees_Ex50Url,
  checkCivilFeesListUrl,
  discontinueClaimUrl,
  countyCourtJudgmentsUri,
  findCourtTribunalUrl,
  thirdPartyDebtOrChargingOrderUrl,
  warrantOfControlUrl,
  whatToDoUrl, applicationNoticeUrl, feesHelpUrl, enforceJudgementUrl,
} from 'common/utils/externalURLs';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import { t } from 'i18next';
import {Claim} from 'models/claim';
import {getGaRedirectionUrl} from 'services/commons/generalApplicationHelper';
import {AppRequest} from 'models/AppRequest';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {isJudgmentBufferEnabled} from '../../../app/auth/launchdarkly/launchDarklyClient';

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);
const qmInformationController = Router();

const qmStartViewPath = 'features/queryManagement/qm-information-template.njk';

enum Version {
  IF_YOU_STILL_NEED_AN_UPDATE = 'V1',
  IF_YOU_STILL_NEED_HELP = 'V2',
}

const getCommonInformationSolveProblems = (pageSection: PageSectionBuilder, claimId: string)=> {
  const submitResponseClaimCommonInfo = 'PAGES.QM.QUALIFY_SECTIONS.COMMON_SOLVE_PROBLEMS';
  pageSection
    .addLink(`${submitResponseClaimCommonInfo}.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, QM_SHARE_QUERY_CONFIRMATION), `${submitResponseClaimCommonInfo}.LINK_1.TEXT_BEFORE`, `${submitResponseClaimCommonInfo}.LINK_1.TEXT_AFTER`)
    .addLink(`${submitResponseClaimCommonInfo}.LINK_2.TEXT`, findCourtTribunalUrl, `${submitResponseClaimCommonInfo}.LINK_2.TEXT_BEFORE`, null, null, true);
};

const addClaimDocumentsContent = async (pageSection: PageSectionBuilder, claimId: string, claim: Claim, qualifySectionInfo: string): Promise<Version> => {
  if (claim.isCaseProgressionCaseState()) {
    pageSection
      .addFullStopLink(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.CP_STATE.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, UPLOAD_YOUR_DOCUMENTS_URL), `${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.CP_STATE.LINK_1.TEXT_BEFORE`)
      .addParagraph(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.CP_STATE.PARAGRAPH_1`)
      .addFullStopLink(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.CP_STATE.LINK_2.TEXT`, constructResponseUrlWithIdParams(claimId, await getGaRedirectionUrl(claim, true)), `${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.CP_STATE.LINK_2.TEXT_BEFORE`);
  } else {
    pageSection
      .addTitle(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.SUBTITLE_1`)
      .addParagraph(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.PARAGRAPH_1`)
      .addParagraph(`${qualifySectionInfo}.CLAIM_DOCUMENTS_AND_EVIDENCE.PARAGRAPH_2`);
  }
  return Version.IF_YOU_STILL_NEED_HELP;
};

const addClaimNotPaidContent = (pageSection: PageSectionBuilder, claimId: string, claim: Claim, qualifySectionInfo: string, lang: string, judgmentBufferEnabled: boolean): Version => {
  const isCCJLinkEnabled = claim.isClaimant()
    && claim.isDeadLinePassed()
    && claim.isDefendantNotResponded(judgmentBufferEnabled);
  const isAwaitingDefendantResponse = claim.isDefendant() && claim.isDefendantNotResponded(judgmentBufferEnabled);
  if (isAwaitingDefendantResponse) {
    pageSection.addFullStopLink(`${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, BILINGUAL_LANGUAGE_PREFERENCE_URL), `${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_1.TEXT_BEFORE`);
  } else {
    pageSection.addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID.TEXT_1`);
  }
  pageSection
    .addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID.PARAGRAPH_1`)
    .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID.LI_1`, {lng: lang})}</li>
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID.LI_2`, {lng: lang})}</li>
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID.LI_3`, {lng: lang})}</li>
            </ul>`)
    .addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID.PARAGRAPH_2`)
    .addTitle(`${qualifySectionInfo}.CLAIM_NOT_PAID.SUBTITLE_1`);
  if (isCCJLinkEnabled) {
    pageSection.addLink(`${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_2.TEXT`, constructResponseUrlWithIdParams(claimId, CCJ_PAID_AMOUNT_URL), `${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_2.TEXT_BEFORE`, '.');
  } else {
    pageSection.addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID.PARAGRAPH_WHEN_CCJ_IS_NOT_ENABLED`);
  }
  pageSection.addLink(`${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_2.TEXT`, countyCourtJudgmentsUri, `${qualifySectionInfo}.CLAIM_NOT_PAID.LINK_3.TEXT_BEFORE`, '.', null, true);
  return Version.IF_YOU_STILL_NEED_HELP;
};

const addSettleClaimContent = (pageSection: PageSectionBuilder, claimId: string, claim: Claim, qualifySectionInfo: string): Version => {
  pageSection.addTitle(`${qualifySectionInfo}.SETTLE_CLAIM.SUBTITLE_1`);
  if (claim.isClaimant() && !claim.isClaimSettled()) {
    pageSection.addFullStopLink(`${qualifySectionInfo}.SETTLE_CLAIM.NOT_SETTLED.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, DATE_PAID_URL), `${qualifySectionInfo}.SETTLE_CLAIM.NOT_SETTLED.LINK_1.TEXT_BEFORE`);
  } else {
    pageSection.addParagraph(`${qualifySectionInfo}.SETTLE_CLAIM.TEXT_UPDATE_WITHOUT_LINK`);
  }
  pageSection
    .addTitle(`${qualifySectionInfo}.SETTLE_CLAIM.SUBTITLE_2`)
    .addParagraph(`${qualifySectionInfo}.SETTLE_CLAIM.TEXT_1`);
  return Version.IF_YOU_STILL_NEED_HELP;
};

const getContent = async (claimId: string, claim: Claim, isFollowUpScreen: boolean, qualifyQuestionType: QualifyingQuestionTypeOption, lang: string, judgmentBufferEnabled = false): Promise<{contents: ClaimSummarySection[], showAnythingElseSection: Version}> => {

  const qualifySectionInfo = 'PAGES.QM.QUALIFY_SECTIONS';
  const pageSection = new PageSectionBuilder();
  let showAnythingElseSection: Version = undefined;
  if (isFollowUpScreen) {
    showAnythingElseSection = undefined;
    const linkHref = QM_VIEW_QUERY_URL.replace(':id', claimId);
    pageSection
      .addParagraph(`${qualifySectionInfo}.FOLLOW_UP.PARAGRAPH_1`)
      .addLink(`${qualifySectionInfo}.FOLLOW_UP.LINK.TEXT`, linkHref, `${qualifySectionInfo}.FOLLOW_UP.LINK.TEXT_BEFORE`, `${qualifySectionInfo}.FOLLOW_UP.LINK.TEXT_AFTER`)
      .addParagraph(`${qualifySectionInfo}.FOLLOW_UP.PARAGRAPH_2`)
      .addParagraph(`${qualifySectionInfo}.FOLLOW_UP.PARAGRAPH_3`);
  } else {
    switch (qualifyQuestionType) {
      case QualifyingQuestionTypeOption.ENFORCEMENT_REQUESTS:{
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addParagraph(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.PARAGRAPH_1`)
          .addLink(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_1.TEXT`, whatToDoUrl, `${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_1.TEXT_BEFORE`, null, null, true)
          .addParagraph(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.PARAGRAPH_2`)
          .addParagraph(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.PARAGRAPH_3`)
          .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
              <li><a href="${warrantOfControlUrl}" class="govuk-link" rel="noopener noreferrer" target="_blank">${t(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_2.TEXT`, {lng: lang})}</a></li>
              <li><a href="${attachmentOfEarningsOrderUrl}" class="govuk-link" rel="noopener noreferrer" target="_blank">${t(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_3.TEXT`, {lng: lang})}</a></li>
              <li><a href="${thirdPartyDebtOrChargingOrderUrl}" class="govuk-link" rel="noopener noreferrer" target="_blank">${t(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_4.TEXT`, {lng: lang})}</a></li>
            </ul>`)
          .addLink(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_5.TEXT`, checkCivilFeesListUrl, `${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_5.TEXT_BEFORE`, `${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_5.TEXT_AFTER`, null, true)
          .addLink(`${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_6.TEXT`, feesHelpUrl, `${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_6.TEXT_BEFORE`, `${qualifySectionInfo}.ENFORCEMENT_REQUESTS.LINK_6.TEXT_AFTER`, null, true);
        break;
      }
      case QualifyingQuestionTypeOption.CLAIM_DOCUMENTS_AND_EVIDENCE:
        showAnythingElseSection = await addClaimDocumentsContent(pageSection, claimId, claim, qualifySectionInfo);
        break;
      case QualifyingQuestionTypeOption.SUBMIT_RESPONSE_CLAIM:{
        showAnythingElseSection = undefined;
        pageSection
          .addTitle(`${qualifySectionInfo}.SUBMIT_RESPONSE_CLAIM.SUBTITLE_1`)
          .addParagraph(`${qualifySectionInfo}.SUBMIT_RESPONSE_CLAIM.PARAGRAPH_1`);
        getCommonInformationSolveProblems(pageSection, claimId);
        break;
      }
      case QualifyingQuestionTypeOption.SEE_THE_CLAIM_ON_MY_ACCOUNT:{
        showAnythingElseSection = undefined;
        pageSection
          .addTitle(`${qualifySectionInfo}.SEE_THE_CLAIM_ON_MY_ACCOUNT.SUBTITLE_1`)
          .addParagraph(`${qualifySectionInfo}.SEE_THE_CLAIM_ON_MY_ACCOUNT.PARAGRAPH_1`);
        getCommonInformationSolveProblems(pageSection, claimId);
        break;
      }
      case QualifyingQuestionTypeOption.VIEW_DOCUMENTS_ON_MY_ACCOUNT:{
        showAnythingElseSection = undefined;
        pageSection
          .addTitle(`${qualifySectionInfo}.VIEW_DOCUMENTS_ON_MY_ACCOUNT.SUBTITLE_1`)
          .addParagraph(`${qualifySectionInfo}.VIEW_DOCUMENTS_ON_MY_ACCOUNT.PARAGRAPH_1`);
        getCommonInformationSolveProblems(pageSection, claimId);
        break;
      }
      case QualifyingQuestionTypeOption.GENERAL_UPDATE: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_AN_UPDATE;
        pageSection
          .addParagraph(`${qualifySectionInfo}.GENERAL_UPDATE.PARAGRAPH_1`)
          .addParagraph(`${qualifySectionInfo}.GENERAL_UPDATE.PARAGRAPH_2`)
          .addParagraph(`${qualifySectionInfo}.GENERAL_UPDATE.PARAGRAPH_3`)
          .addParagraph(`${qualifySectionInfo}.GENERAL_UPDATE.PARAGRAPH_4`);
        break;
      }
      case QualifyingQuestionTypeOption.CLAIM_NOT_PAID:
        showAnythingElseSection = addClaimNotPaidContent(pageSection, claimId, claim, qualifySectionInfo, lang, judgmentBufferEnabled);
        break;
      case QualifyingQuestionTypeOption.CLAIM_NOT_PAID_AFTER_JUDGMENT: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.PARAGRAPH_1`)
          .addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.PARAGRAPH_2`)
          .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LI_1`, {lng: lang})}</li>
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LI_2`, {lng: lang})}</li>
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LI_3`, {lng: lang})}</li>
              <li>${t(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LI_4`, {lng: lang})}</li>
            </ul>`)
          .addLink(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_1.TEXT`, whatToDoUrl, `${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_1.TEXT_BEFORE`, '.', null, true)
          .addTitle(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.SUBTITLE_1`)
          .addParagraph(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.PARAGRAPH_3`)
          .addLink(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_2.TEXT`, feesHelpUrl, `${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_2.TEXT_BEFORE`, `${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_2.TEXT_AFTER`, null, true)
          .addFullStopLink(`${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_3.TEXT`, checkCivilFees_Ex50Url, `${qualifySectionInfo}.CLAIM_NOT_PAID_AFTER_JUDGMENT.LINK_3.TEXT_BEFORE`, null, null, true);

        break;
      }
      case QualifyingQuestionTypeOption.CHANGE_THE_HEARING_DATE:
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection.addLink(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, await getGaRedirectionUrl(claim, null, true)), `${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_1.TEXT_BEFORE`, '.')
          .addParagraph(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.PARAGRAPH_1`)
          .addParagraph(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.PARAGRAPH_2`)
          .addParagraph(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.PARAGRAPH_3`)
          .addLink(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_2.TEXT`, checkCivilFeesListUrl, `${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_2.TEXT_BEFORE`, `${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_2.TEXT_AFTER`, '', true)
          .addParagraph(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.PARAGRAPH_4`)
          .addLink(`${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_3.TEXT`, feesHelpUrl, `${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_3.TEXT_BEFORE`, `${qualifySectionInfo}.CHANGE_THE_HEARING_DATE.LINK_3.TEXT_AFTER`, '', true);
        break;
      case QualifyingQuestionTypeOption.CHANGE_SOMETHING_ABOUT_THE_HEARING:
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection.addParagraph(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.PARAGRAPH_1`)
          .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
            <li>${t(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LIST_1`, {lng: lang})}</li>
            <li>${t(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LIST_2`, {lng: lang})}</li>
            </ul>`)
          .addLink(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, await getGaRedirectionUrl(claim)), `${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_1.TEXT_BEFORE`, `${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_1.TEXT_AFTER`)
          .addParagraph(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.PARAGRAPH_2`)
          .addLink(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_3.TEXT`, feesHelpUrl, `${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_3.TEXT_BEFORE`, `${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_3.TEXT_AFTER`, null, true)
          .addFullStopLink(`${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_2.TEXT`, checkCivilFeesListUrl, `${qualifySectionInfo}.CHANGE_SOMETHING_ABOUT_THE_HEARING.LINK_2.TEXT_BEFORE`, null, '', true);
        break;
      case QualifyingQuestionTypeOption.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING:
        pageSection.addParagraph(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.PARAGRAPH_1`)
          .addParagraph(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.PARAGRAPH_2`)
          .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
            <li>${t(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.LIST_1`, {lng: lang})}</li>
            <li>${t(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.LIST_2`, {lng: lang})}</li>
            <li>${t(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.LIST_3`, {lng: lang})}</li>
            </ul>`)
          .addParagraph(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.PARAGRAPH_3`)
          .addLink(`${qualifySectionInfo}.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING.LINK_1.TEXT`, findCourtTribunalUrl, null, null, null, true);
        break;
      case QualifyingQuestionTypeOption.PAID_OR_PARTIALLY_PAID_JUDGMENT: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addTitle(`${qualifySectionInfo}.PAID_OR_PARTIALLY_PAID_JUDGMENT.SUBTITLE_1`)
          .addParagraph(`${qualifySectionInfo}.PAID_OR_PARTIALLY_PAID_JUDGMENT.PARAGRAPH_1`)
          .addFullStopLink(`${qualifySectionInfo}.PAID_OR_PARTIALLY_PAID_JUDGMENT.LINK_1.TEXT`, enforceJudgementUrl, `${qualifySectionInfo}.PAID_OR_PARTIALLY_PAID_JUDGMENT.LINK_1.TEXT_BEFORE`, null, '', true);
        break;
      }
      case QualifyingQuestionTypeOption.SETTLE_CLAIM:
        showAnythingElseSection = addSettleClaimContent(pageSection, claimId, claim, qualifySectionInfo);
        break;
      case QualifyingQuestionTypeOption.AMEND_CLAIM_DETAILS: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addParagraph(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.TEXT_1`)
          .addRawHtml(`<ul class="govuk-list govuk-list--bullet">
                <li>${t(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LI_1`, {lng: lang})}</li>
                <li>${t(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LI_2`, {lng: lang})}</li>
                <li>${t(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LI_3`, {lng: lang})}</li>
              </ul>`)
          .addLink(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_1.TEXT`, constructResponseUrlWithIdParams(claimId, await getGaRedirectionUrl(claim, null, null, true)), `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_1.TEXT_BEFORE`, `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_1.TEXT_AFTER`)
          .addLink(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_2.TEXT`, checkCivilFeesListFullListUrl, `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_2.TEXT_BEFORE`, `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_2.TEXT_AFTER`, null, true)
          .addLink(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_3.TEXT`, feesHelpUrl, `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_3.TEXT_BEFORE`, `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_3.TEXT_AFTER`, null, true)
          .addTitle(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.SUBTITLE_1`)
          .addLink(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_4.TEXT`, 'mailto:contactocmc@justice.gov.uk', `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_4.TEXT_BEFORE`, '.')
          .addTitle(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.SUBTITLE_2`)
          .addLink(`${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_5.TEXT`, constructResponseUrlWithIdParams(claimId, QUERY_MANAGEMENT_CREATE_QUERY), `${qualifySectionInfo}.AMEND_CLAIM_DETAILS.LINK_5.TEXT_BEFORE`, '.');
        break;
      }
      case QualifyingQuestionTypeOption.CLAIM_ENDED: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addLink(`${qualifySectionInfo}.CLAIM_ENDED.LINK_1.TEXT`, discontinueClaimUrl, `${qualifySectionInfo}.CLAIM_ENDED.LINK_1.TEXT_BEFORE`, `${qualifySectionInfo}.CLAIM_ENDED.LINK_1.TEXT_AFTER`, null, true)
          .addParagraph(`${qualifySectionInfo}.CLAIM_ENDED.TEXT_1`)
          .addParagraph(`${qualifySectionInfo}.CLAIM_ENDED.TEXT_2`)
          .addLink(`${qualifySectionInfo}.CLAIM_ENDED.LINK_2.TEXT`, findCourtTribunalUrl, `${qualifySectionInfo}.CLAIM_ENDED.LINK_2.TEXT_BEFORE`, `${qualifySectionInfo}.CLAIM_ENDED.LINK_2.TEXT_AFTER`, null, true);
        break;
      }
      case QualifyingQuestionTypeOption.GA_OFFLINE: {
        showAnythingElseSection = Version.IF_YOU_STILL_NEED_HELP;
        pageSection
          .addLink(`${qualifySectionInfo}.GA_OFFLINE.LINK_1.TEXT`, applicationNoticeUrl, `${qualifySectionInfo}.GA_OFFLINE.LINK_1.TEXT_BEFORE`, `${qualifySectionInfo}.GA_OFFLINE.LINK_1.TEXT_AFTER`, null, true)
          .addLink(`${qualifySectionInfo}.GA_OFFLINE.LINK_2.TEXT`, findCourtTribunalUrl, null, '.', null, true);
        break;
      }

    }
  }
  return {contents: pageSection.build(), showAnythingElseSection};
};

export const getTitle = (qualifyingQuestionTypeOption: QualifyingQuestionTypeOption) => {
  return titleMap[qualifyingQuestionTypeOption];
};

const titleMap: Partial<Record<QualifyingQuestionTypeOption, string>> = {
  [QualifyingQuestionTypeOption.ENFORCEMENT_REQUESTS]: 'PAGES.QM.QUALIFY.TITLES.ENFORCEMENT_REQUESTS',
  [QualifyingQuestionTypeOption.CLAIM_DOCUMENTS_AND_EVIDENCE]: 'PAGES.QM.QUALIFY.TITLES.CLAIM_DOCUMENTS_AND_EVIDENCE',
  [QualifyingQuestionTypeOption.SUBMIT_RESPONSE_CLAIM]: 'PAGES.QM.QUALIFY.TITLES.SUBMIT_RESPONSE_CLAIM',
  [QualifyingQuestionTypeOption.SEE_THE_CLAIM_ON_MY_ACCOUNT]: 'PAGES.QM.QUALIFY.TITLES.SEE_THE_CLAIM_ON_MY_ACCOUNT',
  [QualifyingQuestionTypeOption.VIEW_DOCUMENTS_ON_MY_ACCOUNT]: 'PAGES.QM.QUALIFY.TITLES.VIEW_DOCUMENTS_ON_MY_ACCOUNT',
  [QualifyingQuestionTypeOption.CHANGE_THE_HEARING_DATE]: 'PAGES.QM.QUALIFY.TITLES.CHANGE_THE_HEARING_DATE',
  [QualifyingQuestionTypeOption.CHANGE_SOMETHING_ABOUT_THE_HEARING]: 'PAGES.QM.QUALIFY.TITLES.CHANGE_SOMETHING_ABOUT_THE_HEARING',
  [QualifyingQuestionTypeOption.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING]: 'PAGES.QM.QUALIFY.TITLES.ASK_FOR_HELP_AND_SUPPORT_DURING_MY_HEARING',
  [QualifyingQuestionTypeOption.GENERAL_UPDATE]: 'PAGES.QM.QUALIFY.TITLES.GENERAL_UPDATE',
  [QualifyingQuestionTypeOption.CLAIM_NOT_PAID]: 'PAGES.QM.QUALIFY.TITLES.CLAIM_NOT_PAID',
  [QualifyingQuestionTypeOption.CLAIM_NOT_PAID_AFTER_JUDGMENT]: 'PAGES.QM.QUALIFY.TITLES.CLAIM_NOT_PAID_AFTER_JUDGMENT',
  [QualifyingQuestionTypeOption.PAID_OR_PARTIALLY_PAID_JUDGMENT]: 'PAGES.QM.QUALIFY.TITLES.PAID_OR_PARTIALLY_PAID_JUDGMENT',
  [QualifyingQuestionTypeOption.SETTLE_CLAIM]: 'PAGES.QM.QUALIFY.TITLES.SETTLE_CLAIM',
  [QualifyingQuestionTypeOption.AMEND_CLAIM_DETAILS]: 'PAGES.QM.QUALIFY.TITLES.AMEND_CLAIM_DETAILS',
  [QualifyingQuestionTypeOption.CLAIM_ENDED]: 'PAGES.QM.QUALIFY.TITLES.CLAIM_ENDED',
  [QualifyingQuestionTypeOption.GA_OFFLINE]: 'PAGES.QM.QUALIFY.TITLES.GA_OFFLINE',
};

const renderView = async (claimId: string, claim: Claim, isFollowUpScreen: boolean, qmType: WhatToDoTypeOption, qualifyingQuestionTypeOption: QualifyingQuestionTypeOption, lang: string, res: Response) => {
  const backLinkUrl = BACK_URL;
  const caption = getCaption(qmType);
  const title = isFollowUpScreen? 'PAGES.QM.QUALIFY.TITLES.FOLLOW_UP' : getTitle(qualifyingQuestionTypeOption);
  const createQueryUrl = constructResponseUrlWithIdParams(claimId, QM_SHARE_QUERY_CONFIRMATION);

  const judgmentBufferEnabled = await isJudgmentBufferEnabled();
  const {contents, showAnythingElseSection} = await getContent(claimId, claim, isFollowUpScreen, qualifyingQuestionTypeOption, lang, judgmentBufferEnabled);
  res.render(qmStartViewPath, {
    backLinkUrl,
    pageTitle: title,
    title: title,
    caption,
    contents,
    showAnythingElseSection,
    createQueryUrl,
  });
};

qmInformationController.get([QM_FOLLOW_UP_URL, QM_INFORMATION_URL], (async (req, res , next) => {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const claimId = getRouteParam(req, 'id');
  const qmType = getRouteParam(req, 'qmType') as WhatToDoTypeOption;
  const claim: Claim = await civilServiceClient.retrieveClaimDetails(claimId, <AppRequest>req);
  const qualifyQuestionType = getRouteParam(req, 'qmQualifyOption') as QualifyingQuestionTypeOption || null;
  const isFollowUpScreen = req.path === QM_FOLLOW_UP_URL.replace(':id', claimId);
  await renderView(claimId,claim, isFollowUpScreen, qmType,qualifyQuestionType, lang, res);
}) as RequestHandler);

qmInformationController.post([QM_FOLLOW_UP_URL, QM_INFORMATION_URL], (async (req, res , next) => {
  const claimId = getRouteParam(req, 'id');
  res.redirect(getCancelUrl(claimId));
}) as RequestHandler);

export default qmInformationController;
