import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {NextFunction, Request, Response, Router} from 'express';
import {
  CLAIMANT_RESPONSE_TASK_LIST_URL,
  CLAIMANT_RESPONSE_PART_PAYMENT_RECEIVED_URL,
} from '../../urls';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {
  saveClaimantResponse,
} from 'services/features/claimantResponse/claimantResponseService';
import {
  getGenericOptionForm,
} from 'services/genericForm/genericFormService';

import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {Claim} from 'models/claim';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {ClaimantResponse} from 'models/claimantResponse';
import {ClaimantResponseErrorMessages} from 'form/models/claimantResponse/claimantResponseErrorMessages';
import { AppRequest } from 'common/models/AppRequest';

const partPaymentReceivedController = Router();
const partPaymentReceivedViewPath = 'features/claimantResponse/part-payment-received';
const claimantResponsePropertyName = 'hasDefendantPaidYou';

function renderView(form: GenericForm<GenericYesNo>, res: Response, paidAmount: number): void {
  res.render(partPaymentReceivedViewPath, {form, paidAmount, pageTitle: 'PAGES.CLAIMANT_RESPONSE_PART_PAYMENT_RECEIVED.PAGE_TITLE'});
}

partPaymentReceivedController.get(CLAIMANT_RESPONSE_PART_PAYMENT_RECEIVED_URL, async (req, res, next: NextFunction) => {
  try {
    const claim: Claim = await readClaimantResponseClaim(req as unknown as AppRequest, generateRedisKey(req as unknown as AppRequest));
    const claimantResponse = claim?.claimantResponse ? claim.claimantResponse : new ClaimantResponse();
    renderView(new GenericForm(claimantResponse.hasDefendantPaidYou), res, claim.getPaidAmount());
  } catch (error) {
    next(error);
  }
});

partPaymentReceivedController.post(CLAIMANT_RESPONSE_PART_PAYMENT_RECEIVED_URL, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const claimId = req.params.id;
    const redisKey = generateRedisKey(<AppRequest>req);
    const genericYesNoForm =  new GenericForm(getGenericOptionForm(req.body.option, claimantResponsePropertyName, ClaimantResponseErrorMessages));
    genericYesNoForm.validateSync();

    if (genericYesNoForm.hasErrors()) {
      const claim: Claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);
      renderView(genericYesNoForm, res, claim.getPaidAmount());
    } else {
      await saveClaimantResponse(redisKey, genericYesNoForm.model, claimantResponsePropertyName, undefined, req as unknown as AppRequest);
      res.redirect(constructResponseUrlWithIdParams(claimId, CLAIMANT_RESPONSE_TASK_LIST_URL));
    }
  } catch (error) {
    next(error);
  }
});

export default partPaymentReceivedController;
