import {NextFunction, Request, RequestHandler, Router} from 'express';
import {
  HEARING_FEE_PAYMENT_CONFIRMATION_URL,
  HEARING_FEE_PAYMENT_CONFIRMATION_URL_WITH_UNIQUE_ID,
} from 'routes/features/caseProgression/urls';

import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getRedirectUrl} from 'services/features/caseProgression/hearingFee/paymentConfirmationService';
import {AppRequest} from 'models/AppRequest';
import {deleteUserId} from 'modules/draft-store/paymentSessionStoreService';
import {FeeType} from 'form/models/helpWithFees/feeType';
import {getRouteParam} from 'common/utils/routeParamUtils';

const paymentConfirmationController: Router = Router();

paymentConfirmationController.get([HEARING_FEE_PAYMENT_CONFIRMATION_URL, HEARING_FEE_PAYMENT_CONFIRMATION_URL_WITH_UNIQUE_ID], (async (req:AppRequest | Request, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    await deleteUserId(claimId, FeeType.HEARING);
    const redirectUrl = await getRedirectUrl(claimId,<AppRequest>req);
    res.redirect(constructResponseUrlWithIdParams(claimId, redirectUrl));
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default paymentConfirmationController;
