import {NextFunction, RequestHandler, Response, Router} from 'express';
import {CITIZEN_DEPENDANTS_URL, CITIZEN_PARTNER_SEVERE_DISABILITY_URL} from 'routes/features/response/urls';
import {PartnerSevereDisabilityService} from 'services/features/response/statementOfMeans/partner/partnerSevereDisabilityService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {AppRequest} from 'common/models/AppRequest';
import {getRouteParam} from 'common/utils/routeParamUtils';

const partnerViewPath = 'features/response/statementOfMeans/partner/partner-severe-disability';
const partnerSevereDisabilityController = Router();
const partnerSevereDisabilityService = new PartnerSevereDisabilityService();

function renderView(form: GenericForm<GenericYesNo>, res: Response): void {
  res.render(partnerViewPath, {form});
}

partnerSevereDisabilityController.get(CITIZEN_PARTNER_SEVERE_DISABILITY_URL, (async (req, res, next: NextFunction) => {
  try {
    const partnerSevereDisability = await partnerSevereDisabilityService.getPartnerSevereDisability(generateRedisKey(<AppRequest>req));
    renderView(partnerSevereDisability, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

partnerSevereDisabilityController.post(CITIZEN_PARTNER_SEVERE_DISABILITY_URL,
  (async (req, res, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const form: GenericForm<GenericYesNo> = new GenericForm(new GenericYesNo(req.body.option));
      form.validateSync();
      if (form.hasErrors()) {
        renderView(form, res);
      } else {
        await partnerSevereDisabilityService.savePartnerSevereDisability(generateRedisKey(<AppRequest>req), form);
        res.redirect(constructResponseUrlWithIdParams(claimId, CITIZEN_DEPENDANTS_URL));
      }
    } catch (error) {
      next(error);
    }
  }) as RequestHandler);

export default partnerSevereDisabilityController;
