import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {CLAIMANT_RESPONSE_ACCEPT_REPAYMENT_PLAN_URL, CLAIMANT_RESPONSE_TASK_LIST_URL} from '../../urls';
import {GenericForm} from 'common/form/models/genericForm';
import {AppRequest} from 'common/models/AppRequest';
import {GenericYesNo} from 'common/form/models/genericYesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {saveClaimantResponse} from 'services/features/claimantResponse/claimantResponseService';
import {getSetDatePaymentDetails} from 'services/features/claimantResponse/getSetDatePaymentDetails';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {Claim} from 'common/models/claim';
import {getLng} from 'common/utils/languageToggleUtils';
import {formatDateToFullDate} from 'common/utils/dateUtils';
import {RepaymentPlanSummary} from 'common/form/models/admission/repaymentPlanSummary';
import {
  convertFrequencyToText,
  getFinalPaymentDate,
  getFirstRepaymentDate,
  getPaymentAmount,
  getRepaymentFrequency,
  getRepaymentLength,
} from 'common/utils/repaymentUtils';

const acceptRepaymentPlanController = Router();
const fullAdmitSetDatePaymentPath = 'features/claimantResponse/accept-repayment-plan';

function buildRepaymentPlan(claim: Claim, lang: string): RepaymentPlanSummary {
  return {
    paymentAmount: getPaymentAmount(claim),
    repaymentFrequency: convertFrequencyToText(getRepaymentFrequency(claim), getLng(lang)),
    firstRepaymentDate: formatDateToFullDate(getFirstRepaymentDate(claim), getLng(lang)),
    finalRepaymentDate: formatDateToFullDate(getFinalPaymentDate(claim), getLng(lang)),
    lengthOfRepaymentPlan: getRepaymentLength(claim, getLng(lang)),
  };
}

function renderView(form: GenericForm<GenericYesNo>, repaymentPlan: RepaymentPlanSummary, res: Response, displayHintTextForNoOption: boolean, isPayBySetDate: boolean, defendantName: string, proposedSetDate: string, claim: Claim): void {
  res.render(fullAdmitSetDatePaymentPath, {
    form,
    repaymentPlan,
    displayHintTextForNoOption,
    isPayBySetDate,
    defendantName,
    proposedSetDate,
    pageTitle: 'PAGES.ACCEPT_REPAYMENT_PLAN.PAGE_TITLE',
    responseStatus : claim.responseStatus,
  });
}

acceptRepaymentPlanController.get(CLAIMANT_RESPONSE_ACCEPT_REPAYMENT_PLAN_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const claim: Claim = await readClaimantResponseClaim(req, generateRedisKey(<AppRequest>req));
    const details = await getSetDatePaymentDetails(claim, lang);
    const isPayBySetDate = claim.isDefendantResponsePayBySetDate();
    const displayHintTextForNoOption = claim.isBusiness();
    renderView(new GenericForm(details.fullAdmitAcceptPayment), buildRepaymentPlan(claim, lang), res, displayHintTextForNoOption, isPayBySetDate, details.defendantName, details.proposedSetDate, claim);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

acceptRepaymentPlanController.post(CLAIMANT_RESPONSE_ACCEPT_REPAYMENT_PLAN_URL, (async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = req.params.id;
    const redisKey = generateRedisKey(<AppRequest>req);
    const propertyName = 'fullAdmitSetDateAcceptPayment';
    const form: GenericForm<GenericYesNo> = new GenericForm(new GenericYesNo(req.body.option, 'ERRORS.VALID_YES_NO_SELECTION_VARIATION1'));
    const claim: Claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);
    const details = await getSetDatePaymentDetails(claim, lang);
    const displayHintTextForNoOption = claim.isBusiness();
    const isPayBySetDate = claim.isDefendantResponsePayBySetDate();
    form.validateSync();
    if (form.hasErrors()) {
      renderView(form, buildRepaymentPlan(claim, lang), res, displayHintTextForNoOption, isPayBySetDate, details.defendantName, details.proposedSetDate, claim);
    } else {
      await saveClaimantResponse(redisKey, form.model, propertyName, undefined, req as unknown as AppRequest);
      res.redirect(constructResponseUrlWithIdParams(claimId, CLAIMANT_RESPONSE_TASK_LIST_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default acceptRepaymentPlanController;
