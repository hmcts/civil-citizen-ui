import { GenericForm } from 'common/form/models/genericForm';
import { AppRequest } from 'common/models/AppRequest';
import { InformOtherParties } from 'common/models/generalApplication/informOtherParties';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import { NextFunction, RequestHandler, Response, Router } from 'express';
import { generateRedisKey } from 'modules/draft-store/draftStoreService';
import {getStoredGeneralApplicationClaim} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  BACK_URL,
  GA_APPLICATION_COSTS_URL,
  INFORM_OTHER_PARTIES_URL,
} from 'routes/urls';
import { getCancelUrl, getLast, saveInformOtherParties } from 'services/features/generalApplication/generalApplicationService';
import {
  ApplicationTypeOptionSelection,
  getApplicationTypeOptionByTypeAndDescription,
} from 'models/generalApplication/applicationType';
import {queryParamNumber} from 'common/utils/requestUtils';
import {getRouteParam} from 'common/utils/routeParamUtils';

const viewPath = 'features/generalApplication/inform-other-parties';
const informOtherPartiesController = Router();

const renderView = async (req: AppRequest, res: Response, form?: GenericForm<InformOtherParties>): Promise<void> => {
  const claimId = getRouteParam(req, 'id');
  const redisKey = generateRedisKey(req);
  const claim = await getStoredGeneralApplicationClaim(<AppRequest>req, redisKey);
  const cancelUrl = await getCancelUrl(claimId, claim);
  const backLinkUrl = BACK_URL;
  if (!form) {
    form = new GenericForm(new InformOtherParties(claim.generalApplication?.informOtherParties?.option, claim.generalApplication?.informOtherParties?.reasonForCourtNotInformingOtherParties));
  }
  res.render(viewPath, {
    cancelUrl,
    backLinkUrl,
    applicationType: getApplicationTypeOptionByTypeAndDescription(getLast(claim.generalApplication?.applicationTypes)?.option,ApplicationTypeOptionSelection.BY_APPLICATION_TYPE ),
    form,
  });
};

informOtherPartiesController.get(INFORM_OTHER_PARTIES_URL,(req: AppRequest, res: Response, next: NextFunction) => {
  renderView(req, res).catch((error) => {
    next(error);
  });

});

informOtherPartiesController.post(INFORM_OTHER_PARTIES_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const informOtherParties = new InformOtherParties(req.body.option, req.body?.reasonForCourtNotInformingOtherParties);
    const form = new GenericForm(informOtherParties);
    await form.validate();
    if (form.hasErrors()) {
      return await renderView(req, res, form);
    }
    await saveInformOtherParties(<AppRequest>req, generateRedisKey(req), informOtherParties);
    const index  = queryParamNumber(req, 'index');
    const claimId = getRouteParam(req, 'id');
    res.redirect(constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_APPLICATION_COSTS_URL), index));
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default informOtherPartiesController;
