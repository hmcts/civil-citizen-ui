import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import {
  BACK_URL,
  GA_REQUESTING_REASON_URL,
} from 'routes/urls';
import { GenericForm } from 'common/form/models/genericForm';
import { AppRequest } from 'common/models/AppRequest';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { RequestingReason } from 'models/generalApplication/requestingReason';
import {
  getByIndex,
  getByIndexOrLast,
  getCancelUrl,
  getRequestingReasonNextUrl,
  saveRequestingReason,
} from 'services/features/generalApplication/generalApplicationService';
import { buildRequestingReasonPageContent } from 'services/features/generalApplication/requestingReasonPageBuilder';
import { queryParamNumber } from 'common/utils/requestUtils';
import {
  ApplicationTypeOptionSelection,
  getApplicationTypeOptionByTypeAndDescription,
} from 'models/generalApplication/applicationType';
import {getRouteParam} from 'common/utils/routeParamUtils';

const requestingReasonController = Router();
const viewPath = 'features/generalApplication/requesting-reason';

requestingReasonController.get(GA_REQUESTING_REASON_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const applicationIndex = queryParamNumber(req, 'index') ?? 0;
    const generalApplication = claim.generalApplication;
    const applicationTypeOption = getByIndexOrLast(generalApplication?.applicationTypes, applicationIndex)?.option;
    const requestingReasonText = getByIndex(generalApplication?.requestingReasons, applicationIndex)?.text;
    const requestingReason = new RequestingReason(requestingReasonText);
    const applicationType = getApplicationTypeOptionByTypeAndDescription(applicationTypeOption, ApplicationTypeOptionSelection.BY_APPLICATION_TYPE);
    const contentList = buildRequestingReasonPageContent(applicationTypeOption, lng);
    const backLinkUrl = BACK_URL;
    const cancelUrl = await getCancelUrl(claimId, claim);
    const form = new GenericForm(requestingReason);
    res.render(viewPath, {
      form,
      cancelUrl,
      backLinkUrl,
      applicationType,
      contentList,
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

requestingReasonController.post(GA_REQUESTING_REASON_URL, (async (req: AppRequest | Request, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const redisKey = generateRedisKey(<AppRequest>req);
    const requestingReason = new RequestingReason(req.body.text);
    const applicationIndex = queryParamNumber(req, 'index') ?? 0;
    const applicationTypeOption = getByIndexOrLast(claim.generalApplication?.applicationTypes, applicationIndex)?.option;
    const contentList = buildRequestingReasonPageContent(applicationTypeOption, lng);
    const backLinkUrl = BACK_URL;
    const cancelUrl = await getCancelUrl(claimId, claim);
    const form = new GenericForm(requestingReason);
    await form.validate();
    if (form.hasErrors()) {
      res.render(viewPath, {
        form,
        cancelUrl,
        backLinkUrl,
        applicationType: getApplicationTypeOptionByTypeAndDescription(applicationTypeOption,ApplicationTypeOptionSelection.BY_APPLICATION_TYPE ),
        contentList,
      });
    } else {
      await saveRequestingReason(<AppRequest>req, redisKey, requestingReason, applicationIndex);
      res.redirect(getRequestingReasonNextUrl(req, claim));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default requestingReasonController;
