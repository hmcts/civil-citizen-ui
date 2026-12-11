import {getRepaymentScheduleDisplay} from 'common/utils/repaymentUtils';
import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {RepaymentPlanForm} from 'common/form/models/repaymentPlan/repaymentPlanForm';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericForm} from 'common/form/models/genericForm';
import {
  CLAIMANT_RESPONSE_PAYMENT_PLAN_URL,
} from 'routes/urls';
import {getFinancialDetails, saveClaimantResponse} from 'services/features/claimantResponse/claimantResponseService';
import {
  getClaimantSuggestedInstalmentsForm,
  getClaimantSuggestedInstalmentsPlan,
  updateDayErrorMsg,
} from 'services/features/claimantResponse/claimantSuggestedInstalmentsService';
import {generateRedisKey } from 'modules/draft-store/draftStoreService';
import {getDecisionOnClaimantProposedPlan} from 'services/features/claimantResponse/getDecisionOnClaimantProposedPlan';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {getClaimantResponseClaimById} from 'modules/utilityService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const claimantSuggestedInstalmentsViewPath = 'features/claimantResponse/instalments-plan';
const claimantSuggestedInstalmentsController = Router();
const crParentName = 'suggestedPaymentIntention';
const crPropertyName = 'repaymentPlan';

function renderView(form: GenericForm<RepaymentPlanForm>, res: Response, req: Request, claim:Claim): void {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const financialDetails = getFinancialDetails(claim, lang);
  const repaymentSchedule = getRepaymentScheduleDisplay(form.model.totalClaimAmount, form.model.paymentAmount, form.model.repaymentFrequency);
  res.render(claimantSuggestedInstalmentsViewPath, {form, claim, financialDetails, repaymentSchedule, pageTitle: 'PAGES.CCJ_REPAYMENT_PLAN_INSTALMENTS.TITLE'});
}

claimantSuggestedInstalmentsController.get(CLAIMANT_RESPONSE_PAYMENT_PLAN_URL,  (async (req, res, next: NextFunction) => {
  try {
    const claimantSuggestedInstalmentsPlan = await getClaimantSuggestedInstalmentsPlan(generateRedisKey(req as unknown as AppRequest), req as unknown as AppRequest);
    const claimId = getRouteParam(req, 'id');
    const claim: Claim = await getClaimantResponseClaimById(claimId, req, true);
    renderView(new GenericForm(claimantSuggestedInstalmentsPlan), res, req, claim);
  } catch (error) {
    next(error);
  }
})as RequestHandler);

claimantSuggestedInstalmentsController.post(CLAIMANT_RESPONSE_PAYMENT_PLAN_URL,
  (async (req: Request, res: Response, next: NextFunction) => {
    try {
      const claimantSuggestedInstalments = await getClaimantSuggestedInstalmentsForm(req);
      const claimId = getRouteParam(req, 'id');
      const form = new GenericForm(claimantSuggestedInstalments);
      form.validateSync();
      if (form.hasErrors()) {
        updateDayErrorMsg(form.errors);
        const claimId = getRouteParam(req, 'id');
        const claim: Claim = await getClaimantResponseClaimById(claimId, req, true);
        renderView(form, res, req, claim);
      } else {
        await saveClaimantResponse(generateRedisKey(req as unknown as AppRequest), form.model, crPropertyName, crParentName, req as unknown as AppRequest);
        const redirectUrl = await getDecisionOnClaimantProposedPlan(<AppRequest> req, claimId);
        res.redirect(constructResponseUrlWithIdParams(claimId, redirectUrl));
      }
    } catch (error) {
      next(error);
    }
  })as RequestHandler);

export default claimantSuggestedInstalmentsController;
