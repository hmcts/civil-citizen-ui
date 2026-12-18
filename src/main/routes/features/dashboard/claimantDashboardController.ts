import {NextFunction, RequestHandler, Response, Router} from 'express';
import {
  BREATHING_SPACE_INFO_URL,
  BREATHING_SPACE_LIFT_URL,
  DASHBOARD_CLAIMANT_URL,
} from 'routes/features/dashboard/urls';
import {CANCEL_UNISSUED_CLAIM_URL, DATE_PAID_URL} from '../../urls';
import {
  extractOrderDocumentIdFromNotification,
  getContactCourtLink,
  getDashboardForm,
  getHelpSupportLinks,
  getHelpSupportTitle,
  getNotifications,
} from 'services/dashboard/dashboardService';
import {buildClaimantBreathingSpaceNotification} from 'services/dashboard/breathingSpaceDashboardNotification';
import {Claim} from 'models/claim';
import {CaseState} from 'common/form/models/claimDetails';
import {getDashboardClaimById} from 'modules/utilityService';
import {AppRequest} from 'models/AppRequest';
import {ClaimantOrDefendant} from 'models/partyType';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {
  isCarmEnabledForCase,
  isGaForLipsEnabled,
  isQueryManagementEnabled, isWelshEnabledForMainCase,
  isJudgmentBufferEnabled,
  isEarlyClaimTerminationEnabled,
  isBreathingSpaceEnabled,
} from '../../../app/auth/launchdarkly/launchDarklyClient';
import {t} from 'i18next';
import {isCarmApplicableAndSmallClaim} from 'common/utils/carmToggleUtils';
import {caseNumberPrettify} from 'common/utils/stringUtils';
import {currencyFormatWithNoTrailingZeros} from 'common/utils/currencyFormat';
import {updateFieldDraftClaimFromStore} from 'modules/draft-store/draftStoreService';
import { getViewAllApplicationLink } from 'services/features/generalApplication/generalApplicationService';
import {YesNoUpperCamelCase} from 'form/models/yesNo';
import {getViewMessagesLink} from 'services/features/queryManagement/viewMessagesService';
import {getTotalAmountWithInterestAndFees} from 'modules/claimDetailsService';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {getDraftClaimDeletionDate} from 'common/utils/draftClaimUtils';
import {DashboardNotificationList} from 'models/dashboard/dashboardNotificationList';
import {DashboardNotification} from 'models/dashboard/dashboardNotification';
import {DashboardTask} from 'models/dashboard/taskList/dashboardTask';
import {
  isCancelUnissuedClaimAvailable,
  isUnissuedClaimCancelled,
} from 'services/features/cancelUnissuedClaim/cancelUnissuedClaimService';
import {feesHelpUrl} from 'common/utils/externalURLs';
import {iWantToLinks} from 'common/models/dashboard/iWantToLinks';
import {getDraftClaim} from 'modules/draft-store/draftStoreManagerService';
import {getTTLDaysForCategory, TTLCategory} from 'modules/draft-store/ttlConfig';

const claimantDashboardViewPath = 'features/dashboard/claim-summary-redesign';
const claimantDashboardController = Router();
const HearingUploadDocuments = 'Upload hearing documents';
const ResponseClaimTrack = 'responseClaimTrack';
const GenericDraftClaimNotificationTitle = 'This claim has not been submitted';

const loadDraftClaimant = async (req: AppRequest, userId: string) => {
  const draftResult = await getDraftClaim(req);
  const claim = draftResult?.claimResponse?.case_data
    ? Object.assign(new Claim(), draftResult.claimResponse.case_data)
    : new Claim();
  if (draftResult?.createdAt) {
    claim.draftClaimCreatedAt = new Date(draftResult.createdAt);
  }
  if (draftResult?.expiresAt) {
    claim.draftClaimCacheTtlDays = getTTLDaysForCategory(TTLCategory.DRAFT_CLAIM);
  }
  return {
    claim,
    caseRole: ClaimantOrDefendant.CLAIMANT,
    dashboardId: userId,
    claimIdPrettified: undefined as string | undefined,
    claimAmountFormatted: undefined as string | undefined,
  };
};

const loadIssuedClaimant = async (req: AppRequest, claimId: string) => {
  const claim = await getDashboardClaimById(claimId, req, true);
  const caseRole = claim.isClaimant() ? ClaimantOrDefendant.CLAIMANT : ClaimantOrDefendant.DEFENDANT;
  await updateFieldDraftClaimFromStore(claimId, req, ResponseClaimTrack, claim.responseClaimTrack?.toString());
  if (claim.specRespondentCorrespondenceAddressRequired === YesNoUpperCamelCase.YES) {
    await updateFieldDraftClaimFromStore(claimId, req, 'specRespondentCorrespondenceAddressdetails', claim.specRespondentCorrespondenceAddressdetails);
  } else if (claim?.respondentSolicitorDetails) {
    await updateFieldDraftClaimFromStore(claimId, req, 'respondentSolicitorDetails', claim.respondentSolicitorDetails);
  }
  await updateFieldDraftClaimFromStore(claimId, req, 'respondentSolicitor1EmailAddress', claim?.respondentSolicitor1EmailAddress);
  await updateFieldDraftClaimFromStore(claimId, req, 'specRespondent1Represented', claim.specRespondent1Represented);
  return {
    claim,
    caseRole,
    dashboardId: claimId,
    claimIdPrettified: caseNumberPrettify(claimId),
    claimAmountFormatted: currencyFormatWithNoTrailingZeros(claim.totalClaimAmount),
  };
};

const rememberHearingUploadTask = (req: AppRequest, tasks: DashboardTask[]): void => {
  tasks.forEach((task) => {
    if ((task.taskNameEn?.search(HearingUploadDocuments) ?? -1) > 0) {
      req.session.dashboard = {taskIdHearingUploadDocuments: undefined};
      req.session.dashboard.taskIdHearingUploadDocuments = task.id;
    }
  });
};

claimantDashboardController.get(DASHBOARD_CLAIMANT_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId =  getRouteParam(req, 'id');
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const userId = (<AppRequest>req)?.session?.user?.id.toString();
    const loadedClaimant = claimId === 'draft'
      ? await loadDraftClaimant(req, userId)
      : await loadIssuedClaimant(req, claimId);
    const {claim, caseRole, dashboardId, claimIdPrettified, claimAmountFormatted} = loadedClaimant;
    const totalAmountWithInterestAndFees = (await getTotalAmountWithInterestAndFees(claim, req)).toString();
    const carmEnabled = await isCarmEnabledForCase(claim.submittedDate);
    const isCarmApplicable = isCarmApplicableAndSmallClaim(carmEnabled, claim);
    const dashboardNotifications = await getNotifications(dashboardId, claim, totalAmountWithInterestAndFees, caseRole, req, lng);
    if (await isBreathingSpaceEnabled()
      && claim.isClaimant()
      && claim.hasBreathingSpace()
      && dashboardNotifications?.items) {
      const liftUrl = constructResponseUrlWithIdParams(claimId, BREATHING_SPACE_LIFT_URL);
      dashboardNotifications.items.unshift(buildClaimantBreathingSpaceNotification(claim, liftUrl));
    }
    claim.orderDocumentId = extractOrderDocumentIdFromNotification(dashboardNotifications);
    const isGAFlagEnable = await isGaForLipsEnabled();
    const isQMFlagEnabled = await isQueryManagementEnabled(claim.submittedDate);
    const dashboard = await getDashboardForm(caseRole, claim, totalAmountWithInterestAndFees, dashboardId, req, isCarmApplicable, isGAFlagEnable);
    const draftClaimDeletionDate = claimId === 'draft'
      ? getDraftClaimDeletionDate(claim.draftClaimCreatedAt, claim.draftClaimCacheTtlDays, lng as string)
      : undefined;
    const filteredDashboardNotifications = filterGenericDraftClaimNotification(dashboardNotifications, draftClaimDeletionDate);
    const judgmentBufferEnabled = await isJudgmentBufferEnabled();
    const [iWantToTitle, iWantToLinks, helpSupportTitle, helpSupportLinks]
      = await getSupportLinks(req, claim, claimId, lng, isGAFlagEnable, false, judgmentBufferEnabled);
    const hearing = dashboard?.items[2]?.tasks ? dashboard?.items[2]?.tasks : [];
    rememberHearingUploadTask(req, hearing);
    const welshEnabled = await isWelshEnabledForMainCase();
    const showWelshPartyBanner = welshEnabled && claim.isAnyPartyBilingual() && !isUnissuedClaimCancelled(claim);
    const showErrorAwaitingTranslation = welshEnabled && 'errorAwaitingTranslation' in req.query;
    const showErrorDocumentNotAvailable = 'errorDocumentNotAvailable' in req.query;

    res.render(claimantDashboardViewPath, {
      claim: claim,
      claimId,
      claimIdPrettified,
      claimAmountFormatted,
      dashboardTaskList: dashboard,
      dashboardNotifications: filteredDashboardNotifications,
      draftClaimDeletionDate,
      iWantToTitle,
      iWantToLinks,
      helpSupportTitle,
      helpSupportLinks,
      lang: lng,
      pageTitle: 'PAGES.DASHBOARD.PAGE_TITLE',
      isQMFlagEnabled,
      showWelshPartyBanner,
      showErrorAwaitingTranslation,
      showErrorDocumentNotAvailable,
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

const filterGenericDraftClaimNotification = (
  dashboardNotifications: DashboardNotificationList | undefined,
  draftClaimDeletionDate: string | undefined,
): DashboardNotificationList | undefined => {
  if (!draftClaimDeletionDate || !dashboardNotifications?.items) {
    return dashboardNotifications;
  }

  dashboardNotifications.items = dashboardNotifications.items.filter((notification) => !isGenericDraftClaimNotification(notification));
  return dashboardNotifications;
};

const isGenericDraftClaimNotification = (notification: DashboardNotification): boolean => {
  return notification.titleEn === GenericDraftClaimNotificationTitle;
};

const getSupportLinks = async (req: AppRequest, claim: Claim, claimId: string, lng: string, isGAFlagEnable: boolean, isGAlinkEnabled = false, judgmentBufferEnabled = false) => {
  const breathingSpaceEnabled = await isBreathingSpaceEnabled();
  const isAwaitingDefendantResponse = claim.isAwaitingDefendantResponse(judgmentBufferEnabled);
  const showTellUsEndedLink = isAwaitingDefendantResponse ||
    claim.ccdState === CaseState.AWAITING_APPLICANT_INTENTION ||
    claim.ccdState === CaseState.IN_MEDIATION ||
    claim.ccdState === CaseState.JUDICIAL_REFERRAL ||
    claim.ccdState === CaseState.CASE_PROGRESSION ||
    claim.ccdState === CaseState.HEARING_READINESS ||
    claim.ccdState === CaseState.PREPARE_FOR_HEARING_CONDUCT_HEARING ||
    claim.ccdState === CaseState.DECISION_OUTCOME;

  const showGetDebtRespiteLink =
    claim.ccdState === CaseState.AWAITING_RESPONDENT_ACKNOWLEDGEMENT ||
    claim.ccdState === CaseState.AWAITING_APPLICANT_INTENTION ||
    claim.ccdState === CaseState.IN_MEDIATION ||
    claim.ccdState === CaseState.CASE_PROGRESSION ||
    claim.ccdState === CaseState.HEARING_READINESS ||
    claim.ccdState === CaseState.PREPARE_FOR_HEARING_CONDUCT_HEARING ||
    claim.ccdState === CaseState.DECISION_OUTCOME ||
    claim.ccdState === CaseState.All_FINAL_ORDERS_ISSUED;

  const iWantToTitle = t('PAGES.DASHBOARD.SUPPORT_LINKS.I_WANT_TO', { lng });
  const iWantToLinks: iWantToLinks[] = [];

  if (isUnissuedClaimCancelled(claim)) {
    const helpSupportLinksWithoutFees = getHelpSupportLinks(lng).filter(link => link.url !== feesHelpUrl);
    return [iWantToTitle, iWantToLinks, getHelpSupportTitle(lng), helpSupportLinksWithoutFees] as const;
  }

  const earlyClaimTerminationEnabled = await isEarlyClaimTerminationEnabled();
  if (earlyClaimTerminationEnabled && isCancelUnissuedClaimAvailable(claim)) {
    iWantToLinks.push({ text: t('PAGES.DASHBOARD.SUPPORT_LINKS.CANCEL_UNISSUED_CLAIM', { lng }), url: constructResponseUrlWithIdParams(claimId, CANCEL_UNISSUED_CLAIM_URL) });
  }

  const contactCourtLink = await getContactCourtLink(claimId, claim, isGAFlagEnable, lng);
  // Flag off keeps the existing behaviour of always adding the contact court link
  if (contactCourtLink || !earlyClaimTerminationEnabled) {
    iWantToLinks.push(contactCourtLink);
  }

  const viewAllApplicationLink = await getViewAllApplicationLink(req, claim, isGAFlagEnable, lng);
  const viewMessages = await getViewMessagesLink(req, claim, lng);
  if(viewAllApplicationLink) {
    iWantToLinks.push(viewAllApplicationLink);
  }
  if (showTellUsEndedLink) {
    iWantToLinks.push({ text: t('PAGES.DASHBOARD.SUPPORT_LINKS.TELL_US_SETTLED', { lng }), url: constructResponseUrlWithIdParams(claimId, DATE_PAID_URL) });
  }
  if (claim.isClaimant() && breathingSpaceEnabled) {
    if (claim.hasBreathingSpace() && !claim.hasFutureDatedBreathingSpaceExit()) {
      iWantToLinks.push({
        text: t('PAGES.DASHBOARD.SUPPORT_LINKS.LIFT_DEBT_RESPITE', { lng }),
        url: constructResponseUrlWithIdParams(claimId, BREATHING_SPACE_LIFT_URL),
      });
    } else if (!claim.liftBreathing && showGetDebtRespiteLink) {
      iWantToLinks.push({
        text: t('PAGES.DASHBOARD.SUPPORT_LINKS.GET_DEBT_RESPITE', { lng }),
        url: constructResponseUrlWithIdParams(claimId, BREATHING_SPACE_INFO_URL),
      });
    }
  }
  if (viewMessages) {
    iWantToLinks.push(viewMessages);
  }
  const helpSupportTitle = getHelpSupportTitle(lng);
  const helpSupportLinks = getHelpSupportLinks(lng);

  return [iWantToTitle, iWantToLinks, helpSupportTitle, helpSupportLinks] as const;
};

export default claimantDashboardController;
