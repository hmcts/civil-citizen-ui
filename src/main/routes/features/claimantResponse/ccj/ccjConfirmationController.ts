import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {NextFunction, RequestHandler, Router} from 'express';
import {CCJ_CONFIRMATION_URL} from 'routes/urls';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {ccjConfirmationGuard} from 'routes/guards/ccjConfirmationGuard';
import {AppRequest} from 'common/models/AppRequest';
import {isJudgmentBufferEnabled} from '../../../../app/auth/launchdarkly/launchDarklyClient';
import {t} from 'i18next';

const ccjConfirmationController = Router();
ccjConfirmationController.get(CCJ_CONFIRMATION_URL, ccjConfirmationGuard, (async (req, res, next: NextFunction) => {
  try {
    const claim = await readClaimantResponseClaim(req as unknown as AppRequest, generateRedisKey(req as unknown as AppRequest));
    const defendantName = claim.getDefendantFullName();
    const isJudgmentOnline = claim.isCCJCompleteForJo();
    const judgmentBufferEnabled = await isJudgmentBufferEnabled();
    const isJudgmentRequested = judgmentBufferEnabled && claim.isJudgmentRequested();
    const {processYourRequest, processYourRequest1} = getProcessRequestMessages(isJudgmentOnline, defendantName);
    res.render('features/claimantResponse/ccj/ccj-confirmation', {
      isJudgmentOnline,
      isJudgmentRequested,
      pageTitle: 'PAGES.CCJ_CONFIRMATION.PAGE_TITLE',
      processYourRequest,
      processYourRequest1,
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

function getProcessRequestMessages(isJudgmentOnline: boolean, defendantName: string) {
  if (isJudgmentOnline) {
    return {
      processYourRequest: t('PAGES.CCJ_CONFIRMATION.PROCESS_YOUR_REQUEST_JO', {defendantName}),
      processYourRequest1: t('PAGES.CCJ_CONFIRMATION.NO_LONGER_RESPONSE', {defendantName}),
    };
  } else {
    return {
      processYourRequest: t('PAGES.CCJ_CONFIRMATION.PROCESS_YOUR_REQUEST', {defendantName}),
      processYourRequest1: t('PAGES.CCJ_CONFIRMATION.PROCESS_YOUR_REQUEST_1', {defendantName}),
    };
  }
}
export default ccjConfirmationController;
