
import { NextFunction, RequestHandler, Response, Router } from 'express';
import {
  BACK_URL,
  GA_REQUESTING_REASON_URL,
  ORDER_JUDGE_URL,
} from 'routes/urls';
import { GenericForm } from 'common/form/models/genericForm';
import { AppRequest } from 'common/models/AppRequest';
import {
  ApplicationTypeOptionSelection,
  getApplicationTypeOptionByTypeAndDescription,
} from 'common/models/generalApplication/applicationType';
import {
  addChangeScreenToUrlIfPresent,
  getByIndex,
  getByIndexOrLast,
  getCancelUrl,
  saveOrderJudge,
} from 'services/features/generalApplication/generalApplicationService';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import { OrderJudge } from 'common/models/generalApplication/orderJudge';
import { buildPageContent } from 'services/features/generalApplication/orderJudgePageBuilder';
import { GeneralApplication } from 'common/models/generalApplication/GeneralApplication';
import { queryParamNumber } from 'common/utils/requestUtils';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getRouteParam} from 'common/utils/routeParamUtils';

const orderJudgeController = Router();
const viewPath = 'features/generalApplication/order-judge';

orderJudgeController.get(ORDER_JUDGE_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const cancelUrl = await getCancelUrl(claimId, claim);
    const { applicationTypes, orderJudges } = claim.generalApplication || new GeneralApplication();
    const applicationTypeIndex = queryParamNumber(req, 'index');
    const applicationTypeOption = getByIndexOrLast(applicationTypes, applicationTypeIndex)?.option;
    const orderJudge = getByIndex(orderJudges, applicationTypeIndex) || new OrderJudge();
    const { contentList, hintText } = buildPageContent(applicationTypeOption, lng);
    const backLinkUrl = BACK_URL;

    const form = new GenericForm(orderJudge);
    res.render(viewPath, {
      form,
      cancelUrl,
      backLinkUrl,
      applicationType: getApplicationTypeOptionByTypeAndDescription(applicationTypeOption,ApplicationTypeOptionSelection.BY_APPLICATION_TYPE),
      contentList,
      hintText: orderJudge.text ? orderJudge.text : hintText,
    });
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

orderJudgeController.post(ORDER_JUDGE_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const cancelUrl = await getCancelUrl(claimId, claim);
    const redisKey = generateRedisKey(<AppRequest>req);
    const orderJudge = Object.assign(new OrderJudge(), req.body);
    const index = queryParamNumber(req, 'index');
    const backLinkUrl = BACK_URL;

    const form = new GenericForm(orderJudge);
    await form.validate();
    if (form.hasErrors()) {
      const applicationType = getByIndexOrLast(claim.generalApplication?.applicationTypes, index);
      const applicationTypeOption = applicationType?.option;
      const { contentList, hintText } = buildPageContent(applicationTypeOption, lng);
      res.render(viewPath, {
        form,
        cancelUrl,
        backLinkUrl,
        applicationType: getApplicationTypeOptionByTypeAndDescription(applicationTypeOption,ApplicationTypeOptionSelection.BY_APPLICATION_TYPE ),
        contentList,
        hintText,
      });
    } else {
      await saveOrderJudge(<AppRequest>req, redisKey, orderJudge, index);
      const redirectUrl = constructResponseUrlWithIdParams(claimId, GA_REQUESTING_REASON_URL)
        + (index >= 0 ? `?index=${index}` : '');
      res.redirect(addChangeScreenToUrlIfPresent(redirectUrl, req));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default orderJudgeController;
