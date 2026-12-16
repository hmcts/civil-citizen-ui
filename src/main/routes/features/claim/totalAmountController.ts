import config from 'config';
import {NextFunction, RequestHandler, Response, Router} from 'express';
import {AppRequest} from 'models/AppRequest';
import {getDraftClaim} from 'modules/draft-store/draftStoreManagerService';
import {Claim} from 'models/claim';
import {CLAIM_TOTAL_URL, CLAIMANT_TASK_LIST_URL} from 'routes/features/claim/urls';
import {CivilServiceClient} from 'client/civilServiceClient';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {saveClaimFee} from 'services/features/claim/amount/claimFeesService';
import {calculateInterestToDate} from 'common/utils/interestUtils';

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);
const totalAmountController = Router();
const totalAmountViewPath = 'features/claim/total-amount';

function renderView(form: object, res: Response): void {
  res.render(totalAmountViewPath, {form, pageTitle: 'PAGES.TOTAL_AMOUNT.PAGE_TITLE'});
}

totalAmountController.get(CLAIM_TOTAL_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const draftResult = await getDraftClaim(req);
    const claim = Object.assign(new Claim(), draftResult?.claimResponse?.case_data) as unknown as Claim;
    const interestToDate = await calculateInterestToDate(claim, req);
    const claimFeeData = await civilServiceClient.getClaimFeeData(claim.totalClaimAmount + interestToDate, req);
    const claimFee = convertToPoundsFilter(claimFeeData?.calculatedAmountInPence.toString());
    const hearingResponse = await civilServiceClient.getHearingAmount(claim.totalClaimAmount, req);
    const hearingAmount = convertToPoundsFilter(hearingResponse.calculatedAmountInPence);
    const form = {
      claimAmount: claim.totalClaimAmount?.toFixed(2),
      interestToDate: interestToDate.toFixed(2),
      claimFee,
      totalClaimAmount: ((claim.totalClaimAmount) + (claimFee) + (interestToDate)).toFixed(2),
      hearingAmount,
      hasInterest: claim.hasInterest(),
      hasHelpWithFees: claim.hasHelpWithFees(),
    };
    await saveClaimFee(req, claimFeeData);
    renderView(form, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

totalAmountController.post(CLAIM_TOTAL_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    res.redirect(CLAIMANT_TASK_LIST_URL);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default totalAmountController;
