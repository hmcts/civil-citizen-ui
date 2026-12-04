import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {NextFunction, Request, Response, Router} from 'express';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericForm} from 'common/form/models/genericForm';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {Claim} from 'common/models/claim';
import {formatDateToFullDate} from 'common/utils/dateUtils';
import {getLng} from 'common/utils/languageToggleUtils';
import {
  CourtProposedPlan,
  CourtProposedPlanOptions,
} from 'common/form/models/claimantResponse/courtProposedPlan';
import {
  CLAIMANT_RESPONSE_COURT_OFFERED_INSTALMENTS_URL,
  CLAIMANT_RESPONSE_REJECTION_REASON_URL,
  CLAIMANT_RESPONSE_TASK_LIST_URL,
} from '../../urls';
import {
  getClaimantResponse,
  saveClaimantResponse,
} from 'services/features/claimantResponse/claimantResponseService';
import {
  getFinalPaymentDate,
  getFirstRepaymentDate,
  convertFrequencyToText,
  getNumberOfInstalments,
  getPaymentAmount,
  getRepaymentFrequency,
} from 'common/utils/repaymentUtils';
import { AppRequest } from 'common/models/AppRequest';

const courtProposedPlanViewPath = 'features/claimantResponse/court-proposed-plan';
const courtProposedPlanController = Router();
const crPropertyName = 'decision';
const crParentName = 'courtProposedPlan';

function buildRepaymentPlan(claim: Claim, lng: string): object {
  return {
    paymentAmount: getPaymentAmount(claim),
    repaymentFrequency: convertFrequencyToText(getRepaymentFrequency(claim), getLng(lng)),
    firstRepaymentDate: formatDateToFullDate(new Date(getFirstRepaymentDate(claim)), lng),
    finalRepaymentDate: formatDateToFullDate(new Date(getFinalPaymentDate(claim)), lng),
    repaymentLength: getNumberOfInstalments(claim),
  };
}

function renderView(form: GenericForm<CourtProposedPlan>, repaymentPlan: object, res: Response): void {
  res.render(courtProposedPlanViewPath, { form, repaymentPlan, pageTitle: 'PAGES.CLAIMANT_RESPONSE.COURT_PROPOSED_PLAN.PAGE_TITLE'});
}

courtProposedPlanController.get(CLAIMANT_RESPONSE_COURT_OFFERED_INSTALMENTS_URL, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const redisKey = generateRedisKey(req as unknown as AppRequest);
    const claimantResponse = await getClaimantResponse(redisKey, req as unknown as AppRequest);
    const claim: Claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);

    renderView(new GenericForm(new CourtProposedPlan(claimantResponse.courtProposedPlan?.decision)), buildRepaymentPlan(claim, lng), res);
  } catch (error) {
    next(error);
  }
});

courtProposedPlanController.post(CLAIMANT_RESPONSE_COURT_OFFERED_INSTALMENTS_URL, async (req: Request, res: Response, next) => {
  try {
    const claimId = req.params.id;
    const redisKey = generateRedisKey(req as unknown as AppRequest);
    const courtProposedPlan = new GenericForm(new CourtProposedPlan(req.body.decision));
    courtProposedPlan.validateSync();
    if (courtProposedPlan.hasErrors()) {
      const lng = req.query.lang ? req.query.lang : req.cookies.lang;
      const claim: Claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);
      renderView(courtProposedPlan, buildRepaymentPlan(claim, lng), res);
    } else {
      await saveClaimantResponse(redisKey, courtProposedPlan.model.decision, crPropertyName, crParentName, req as unknown as AppRequest);
      if (courtProposedPlan.model.decision === CourtProposedPlanOptions.ACCEPT_REPAYMENT_PLAN) {
        res.redirect(constructResponseUrlWithIdParams(claimId, CLAIMANT_RESPONSE_TASK_LIST_URL));
      } else {
        res.redirect(constructResponseUrlWithIdParams(claimId, CLAIMANT_RESPONSE_REJECTION_REASON_URL));
      }
    }
  } catch (error) {
    next(error);
  }
});

export default courtProposedPlanController;
