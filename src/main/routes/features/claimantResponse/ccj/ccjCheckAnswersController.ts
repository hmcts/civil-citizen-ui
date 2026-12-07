import {NextFunction, Request, Response, Router} from 'express';
import {CCJ_CHECK_AND_SEND_URL, CCJ_CONFIRMATION_URL, CCJ_DEFENDANT_PAYMENT_DATE_URL} from 'routes/urls';
import { deleteDraftClaimFromStore, generateRedisKey, getCaseDataFromStore } from 'modules/draft-store/draftStoreService';
import {Claim} from 'models/claim';
import {AppRequest} from 'models/AppRequest';
import {GenericForm} from 'form/models/genericForm';
import {StatementOfTruthForm} from 'form/models/statementOfTruth/statementOfTruthForm';
import {QualifiedStatementOfTruth} from 'form/models/statementOfTruth/qualifiedStatementOfTruth';
import {
  getStatementOfTruth,
  getSummarySections,
  saveStatementOfTruth,
} from 'services/features/claimantResponse/ccj/ccjCheckAnswersService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {submitClaimantResponse} from 'services/features/claimantResponse/submission/submitClaimantResponse';
import {getClaimById} from 'modules/utilityService';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {isJudgmentBufferEnabled} from '../../../../app/auth/launchdarkly/launchDarklyClient';

const checkAnswersViewPath = 'features/claimantResponse/ccj/check-answers';
const ccjCheckAnswersController = Router();

async function renderView(req: Request, res: Response, form: GenericForm<StatementOfTruthForm> | GenericForm<QualifiedStatementOfTruth>, claim: Claim) {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const judgmentBufferEnabled = await isJudgmentBufferEnabled();
  const summarySections = await getSummarySections(getRouteParam(req, 'id'), claim, lang, judgmentBufferEnabled);
  const signatureType = form.model?.type;
  res.render(checkAnswersViewPath, {
    form,
    summarySections,
    signatureType,
    pageTitle: 'PAGES.CHECK_YOUR_ANSWER.TITLE',
  });
}

ccjCheckAnswersController.get(CCJ_CHECK_AND_SEND_URL,
  async (req: AppRequest, res: Response, next: NextFunction) => {
    try {
      const claim = await getCaseDataFromStore(generateRedisKey(req as unknown as AppRequest));
      if (claim.isCCJPaymentDateMissing()) {
        res.redirect(constructResponseUrlWithIdParams(getRouteParam(req, 'id'), CCJ_DEFENDANT_PAYMENT_DATE_URL));
        return;
      }
      const form = new GenericForm(getStatementOfTruth(claim));
      await renderView(req, res, form, claim);
    } catch (error) {
      next(error);
    }
  });

ccjCheckAnswersController.post(CCJ_CHECK_AND_SEND_URL, async (req: AppRequest | Request, res: Response, next: NextFunction) => {
  try {
    const isFullAmountRejected = (req.body?.isFullAmountRejected === 'true');
    const claimId = getRouteParam(req, 'id');
    const redisKey = generateRedisKey(req as unknown as AppRequest);
    const draft = await getCaseDataFromStore(redisKey);
    if (draft.isCCJPaymentDateMissing()) {
      res.redirect(constructResponseUrlWithIdParams(claimId, CCJ_DEFENDANT_PAYMENT_DATE_URL));
      return;
    }
    const form = new GenericForm((req.body.type === 'qualified')
      ? new QualifiedStatementOfTruth(isFullAmountRejected, req.body.signed, req.body.directionsQuestionnaireSigned, req.body.signerName, req.body.signerRole)
      : new StatementOfTruthForm(isFullAmountRejected, req.body.type, req.body.signed, req.body.directionsQuestionnaireSigned));
    await form.validate();
    if (form.hasErrors()) {
      const claim = await getClaimById(claimId, req, true);
      await renderView(req, res, form, claim);
      return;
    } else {
      await saveStatementOfTruth(redisKey, form.model);
      const judgmentBufferEnabled = await isJudgmentBufferEnabled();
      await submitClaimantResponse(<AppRequest>req, judgmentBufferEnabled);
      await deleteDraftClaimFromStore(redisKey);
      res.redirect(constructResponseUrlWithIdParams(claimId, CCJ_CONFIRMATION_URL));
    }
  } catch (error) {
    next(error);
    return;
  }
});

export default ccjCheckAnswersController;
