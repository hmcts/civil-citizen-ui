import {persistClaimantResponseClaim, readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {NextFunction, Response, Router} from 'express';
import {
  CCJ_EXTENDED_PAID_AMOUNT_SUMMARY_URL,
  CLAIMANT_RESPONSE_TASK_LIST_URL,
} from 'routes/urls';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {getJudgmentAmountSummary} from 'services/features/claimantResponse/ccj/judgmentAmountSummaryService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {ChooseHowToProceed} from 'common/form/models/claimantResponse/chooseHowToProceed';
import {ChooseHowProceed} from 'common/models/chooseHowProceed';
import {isJudgmentBufferEnabled} from '../../../../app/auth/launchdarkly/launchDarklyClient';
const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('judgmentAmountSummaryExtendedController');
const judgmentAmountSummaryExtendedController = Router();
const judgementAmountSummaryViewPath = 'features/claimantResponse/ccj/judgement-amount-summary';

async function renderView(req: AppRequest, res: Response, claim: Claim, lang: string, claimFee: number) {
  const judgmentBufferEnabled = await isJudgmentBufferEnabled();
  const judgmentSummaryDetails = await getJudgmentAmountSummary(claim, claimFee, lang, judgmentBufferEnabled);
  const claimAmountAccepted: number = claim.hasClaimantAcceptedDefendantAdmittedAmount() ? claim.partialAdmissionPaymentAmount() : claim.totalClaimAmount;
  res.render(judgementAmountSummaryViewPath, {
    claimAmount: claimAmountAccepted,
    claimFee,
    judgmentSummaryDetails,
    pageTitle: 'PAGES.JUDGMENT_AMOUNT.PAGE_TITLE',
  });
}

judgmentAmountSummaryExtendedController.get(
  CCJ_EXTENDED_PAID_AMOUNT_SUMMARY_URL,
  (req: AppRequest, res: Response, next: NextFunction) => {
    (async () => {
      try {
        const lang = req.query.lang ? req.query.lang : req.cookies.lang;
        const claim = await readClaimantResponseClaim(req, generateRedisKey(req));

        if (!claim.claimFee?.calculatedAmountInPence) {
          logger.error('Claim fee is not set for claim id: ' + claim.id + '');
          throw new Error();
        }
        const claimFee = convertToPoundsFilter(
          claim.claimFee?.calculatedAmountInPence,
        );
        await renderView(req, res, claim, lang, claimFee);
      } catch (error) {
        next(error);
      }
    })();
  },
);

judgmentAmountSummaryExtendedController.post(CCJ_EXTENDED_PAID_AMOUNT_SUMMARY_URL, async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claim = await readClaimantResponseClaim(req, generateRedisKey(req));
    claim.claimantResponse.chooseHowToProceed = new ChooseHowToProceed(ChooseHowProceed.REQUEST_A_CCJ);
    const userId = req.session.user?.id;
    logger.info(`Saving claimant response: userId: ${userId} claimId: ${req.params.id}`);
    await persistClaimantResponseClaim(req, generateRedisKey(req), claim, true, userId);
    res.redirect(constructResponseUrlWithIdParams(req.params.id, CLAIMANT_RESPONSE_TASK_LIST_URL));
  } catch (error) {
    next(error);
  }
});

export default judgmentAmountSummaryExtendedController;
