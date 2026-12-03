import {NextFunction, Router} from 'express';
import {CLAIMANT_RESPONSE_REJECTION_REASON_URL, CLAIMANT_RESPONSE_TASK_LIST_URL} from '../../urls';
import {GenericForm} from '../../../common/form/models/genericForm';
import {constructResponseUrlWithIdParams} from '../../../common/utils/urlFormatter';
import {RejectionReason} from '../../../common/form/models/claimantResponse/rejectionReason';
import {
  getClaimantResponse,
  saveClaimantResponse,
} from '../../../../main/services/features/claimantResponse/claimantResponseService';
import {CourtProposedPlanOptions} from 'common/form/models/claimantResponse/courtProposedPlan';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import { AppRequest } from 'common/models/AppRequest';

const claimantRejectionReasonPath = 'features/claimantResponse/rejection-reason';
const rejectionReasonController = Router();
const pageTitle= 'PAGES.CLAIMANT_RESPONSE_REJECTION_REASON.PAGE_TITLE';

rejectionReasonController.get(CLAIMANT_RESPONSE_REJECTION_REASON_URL, async (req, res, next: NextFunction) => {
  try {
    const claimantResponse = await getClaimantResponse(generateRedisKey(req as unknown as AppRequest), req as unknown as AppRequest);
    const courtProposedPlanDecision = claimantResponse.isRequestJudgePaymentPlan ? CourtProposedPlanOptions.JUDGE_REPAYMENT_PLAN : '';
    const rejectionReason = claimantResponse ?
      claimantResponse.rejectionReason : new RejectionReason();
    res.render(claimantRejectionReasonPath, {form: new GenericForm(rejectionReason), courtProposedPlanDecision: courtProposedPlanDecision, pageTitle});
  } catch (error) {
    next(error);
  }
});

rejectionReasonController.post(CLAIMANT_RESPONSE_REJECTION_REASON_URL, async (req, res, next: NextFunction) => {
  const reason: RejectionReason = new RejectionReason(req.body.text);
  const form: GenericForm<RejectionReason> = new GenericForm(reason);
  const redisKey = generateRedisKey(req as unknown as AppRequest);
  await form.validate();
  if (form.hasErrors()) {
    const claimantResponse = await getClaimantResponse(redisKey, req as unknown as AppRequest);
    const courtProposedPlanDecision = claimantResponse.isRequestJudgePaymentPlan ? CourtProposedPlanOptions.JUDGE_REPAYMENT_PLAN : '';
    res.render(claimantRejectionReasonPath, { form, courtProposedPlanDecision: courtProposedPlanDecision, pageTitle});
  } else {
    try {
      await saveClaimantResponse(redisKey, reason, 'rejectionReason', undefined, req as unknown as AppRequest);
      res.redirect(constructResponseUrlWithIdParams(req.params.id, CLAIMANT_RESPONSE_TASK_LIST_URL));
    } catch (error) {
      next(error);
    }
  }
});

export default rejectionReasonController;
