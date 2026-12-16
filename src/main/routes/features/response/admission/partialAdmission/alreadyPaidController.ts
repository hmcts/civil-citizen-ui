import {NextFunction, RequestHandler, Response, Router} from 'express';
import {CITIZEN_ALREADY_PAID_URL, RESPONSE_TASK_LIST_URL} from 'routes/features/response/urls';
import {
  PartialAdmissionService,
} from 'services/features/response/admission/partialAdmission/partialAdmissionService';
import {GenericForm} from 'form/models/genericForm';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericYesNo} from 'form/models/genericYesNo';
import {AppRequest} from 'common/models/AppRequest';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const alreadyPaidController = Router();
const citizenAlreadyPaidViewPath = 'features/response/admission/partialAdmission/already-paid';
const partialAdmissionService = new PartialAdmissionService();

function renderView(form: GenericForm<GenericYesNo>, res: Response): void {
  res.render(citizenAlreadyPaidViewPath, {form});
}

alreadyPaidController.get(CITIZEN_ALREADY_PAID_URL, (async (req, res, next: NextFunction) => {
  try {
    const alreadyPaidForm = new GenericForm(new GenericYesNo(await partialAdmissionService.getClaimAlreadyPaid(generateRedisKey(<AppRequest>req)), 'ERRORS.ALREADY_PAID_REQUIRED'));
    renderView(alreadyPaidForm, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

alreadyPaidController.post(CITIZEN_ALREADY_PAID_URL, (async (req, res, next: NextFunction) => {
  try {
    const alreadyPaidForm = new GenericForm(new GenericYesNo(req.body.option, 'ERRORS.ALREADY_PAID_REQUIRED'));
    await alreadyPaidForm.validate();

    if (alreadyPaidForm.hasErrors()) {
      renderView(alreadyPaidForm, res);
    } else {
      await partialAdmissionService.saveClaimAlreadyPaid(generateRedisKey(<AppRequest>req), alreadyPaidForm.model.option);
      const claimId = getRouteParam(req, 'id');
      res.redirect(constructResponseUrlWithIdParams(claimId, RESPONSE_TASK_LIST_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default alreadyPaidController;
