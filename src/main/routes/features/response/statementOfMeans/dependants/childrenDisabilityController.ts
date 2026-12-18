import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {CHILDREN_DISABILITY_URL, CITIZEN_OTHER_DEPENDANTS_URL} from 'routes/features/response/urls';
import {
  getChildrenDisability,
  saveChildrenDisability,
} from 'services/features/response/statementOfMeans/dependants/childrenDisabilityService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {AppRequest} from 'common/models/AppRequest';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const childrenDisabilityViewPath = 'features/response/statementOfMeans/dependants/children-disability';
const childrenDisabilityController = Router();

childrenDisabilityController
  .get(CHILDREN_DISABILITY_URL,
    (async (req: Request, res: Response, next: NextFunction) => {
      try {
        const childrenDisability: GenericYesNo = await getChildrenDisability(generateRedisKey(<AppRequest>req));
        const form = new GenericForm(childrenDisability);
        res.render(childrenDisabilityViewPath,{form});
      } catch (error) {
        next(error);
      }
    }) as RequestHandler)
  .post(
    CHILDREN_DISABILITY_URL,
    (async (req: Request, res: Response, next: NextFunction) => {
      const claimId = getRouteParam(req, 'id');
      const childrenDisability: GenericYesNo = new GenericYesNo(req.body.option);
      const form: GenericForm<GenericYesNo> = new GenericForm(childrenDisability);
      await form.validate();

      if (form.hasErrors()) {
        res.render(childrenDisabilityViewPath, {form});
      } else {
        try {
          await saveChildrenDisability(generateRedisKey(<AppRequest>req), childrenDisability);
          res.redirect(constructResponseUrlWithIdParams(claimId, CITIZEN_OTHER_DEPENDANTS_URL));
        }
        catch (error) {
          next(error);
        }
      }
    }) as RequestHandler);

export default childrenDisabilityController;
