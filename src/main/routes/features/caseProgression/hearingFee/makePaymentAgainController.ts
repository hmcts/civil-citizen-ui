import {NextFunction, Request, RequestHandler, Router} from 'express';
import {HEARING_FEE_MAKE_PAYMENT_AGAIN_URL} from 'routes/features/caseProgression/urls';

import {getRedirectUrl} from 'services/features/caseProgression/hearingFee/makePaymentAgainService';
import {AppRequest} from 'models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const makePaymentAgainController: Router = Router();

makePaymentAgainController.get(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL, (async (req:AppRequest | Request, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const redirectUrl = await getRedirectUrl(claimId, <AppRequest>req);
    res.redirect(redirectUrl);
  }catch (error) {
    next(error);
  }
}) as RequestHandler);

export default makePaymentAgainController;
