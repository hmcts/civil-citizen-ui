import {Router, Response, NextFunction, RequestHandler} from 'express';
import {CLAIMANT_TASK_LIST_URL} from 'routes/features/claim/urls';
import {AppRequest} from 'models/AppRequest';
import {getTaskLists} from 'services/features/claim/taskListService';
import {calculateTotalAndCompleted} from 'services/features/common/taskListService';
import {t} from 'i18next';
import {getDraftClaim, createOrLoadDraft} from 'modules/draft-store/draftStoreManagerService';
import {Claim} from 'models/claim';
import {claimIssueTaskListGuard} from 'routes/guards/claimIssueTaskListGuard';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {getDraftClaimDeletionDate} from 'common/utils/draftClaimUtils';
import {getTTLDaysForCategory, TTLCategory} from 'modules/draft-store/ttlConfig';
import {hasDraftClaimBeenSubmitted} from 'common/models/dashboard/dashboardItem';

const taskListViewPath = 'features/claim/task-list';
const claimTaskListController = Router();

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

type DraftClaimResult = Awaited<ReturnType<typeof getDraftClaim>>;

const claimFromDraftResult = (draftResult: DraftClaimResult): Claim =>
  draftResult?.claimResponse?.case_data
    ? Object.assign(new Claim(), draftResult.claimResponse.case_data)
    : new Claim();

const createDashboardForNewDraft = async (req: AppRequest, draftResult: DraftClaimResult): Promise<void> => {
  if (draftResult?.isNew) {
    await civilServiceClient.createDashboard(req);
  }
};

const refreshSubmittedDraft = async (req: AppRequest, draftResult: DraftClaimResult, caseData: Claim) => {
  if (!draftResult || !hasDraftClaimBeenSubmitted(caseData)) {
    return {draftResult, caseData};
  }
  const replacement = await createOrLoadDraft(req);
  await createDashboardForNewDraft(req, replacement);
  return {draftResult: replacement, caseData: claimFromDraftResult(replacement)};
};

const loadMissingDraft = async (req: AppRequest, draftResult: DraftClaimResult, caseData: Claim) => {
  if (draftResult) {
    return {draftResult, caseData};
  }
  const replacement = await createOrLoadDraft(req);
  await createDashboardForNewDraft(req, replacement);
  return {draftResult: replacement, caseData: claimFromDraftResult(replacement)};
};

claimTaskListController.get(CLAIMANT_TASK_LIST_URL, claimIssueTaskListGuard, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.session?.user?.id;
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    let draftResult = await getDraftClaim(req);
    let caseData = claimFromDraftResult(draftResult);
    ({draftResult, caseData} = await refreshSubmittedDraft(req, draftResult, caseData));
    ({draftResult, caseData} = await loadMissingDraft(req, draftResult, caseData));

    if (!caseData.draftClaimCreatedAt && draftResult?.createdAt) {
      caseData.draftClaimCreatedAt = new Date(draftResult.createdAt);
      caseData.draftClaimCacheTtlDays = getTTLDaysForCategory(TTLCategory.DRAFT_CLAIM);
    }

    if (req.session && draftResult?.rawResponse?.draftId) {
      req.session.draftId = draftResult.rawResponse.draftId;
    }

    const taskLists = getTaskLists(caseData, userId, lng);
    const draftClaimDeletionDate = getDraftClaimDeletionDate(
      caseData?.draftClaimCreatedAt,
      caseData?.draftClaimCacheTtlDays,
      lng as string,
    );
    const {completed, total} = calculateTotalAndCompleted(taskLists);
    const description = t('PAGES.CLAIM_TASK_LIST.COMPLETED_SECTIONS', {completed, total, lng});
    const title = completed < total
      ? t('PAGES.CLAIM_TASK_LIST.APPLICATION_INCOMPLETE', {lng})
      : t('PAGES.CLAIM_TASK_LIST.APPLICATION_COMPLETE', {lng});
    res.render(taskListViewPath, {
      taskLists,
      title,
      description,
      draftClaimDeletionDate,
      pageTitle: 'PAGES.CLAIM_TASK_LIST.PAGE_TITLE',
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default claimTaskListController;
