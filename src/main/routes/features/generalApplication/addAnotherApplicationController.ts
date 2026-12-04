import {NextFunction, Response, Router} from 'express';
import {AppRequest} from 'common/models/AppRequest';
import {
  APPLICATION_TYPE_URL, BACK_URL,
  GA_ADD_ANOTHER_APPLICATION_URL,
  GA_WANT_TO_UPLOAD_DOCUMENTS_URL,
} from 'routes/urls';
import {getClaimForGeneralApplication, saveGeneralApplicationClaim} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  getByIndexOrLast,
  getCancelUrl, removeAllOtherApplications,
  resolveApplicationIndex,
} from 'services/features/generalApplication/generalApplicationService';
import {
  ApplicationTypeOptionSelection,
  getApplicationTypeOptionByTypeAndDescription,
  LinkFromValues,
} from 'common/models/generalApplication/applicationType';
import {GenericForm} from 'common/form/models/genericForm';
import {GenericYesNo} from 'common/form/models/genericYesNo';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {YesNo} from 'form/models/yesNo';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import {getRouteParam} from 'common/utils/routeParamUtils';

const addAnotherApplicationController = Router();
const viewPath = 'features/generalApplication/add-another-application';

const renderView = async (req: AppRequest, res: Response, form?: GenericForm<GenericYesNo>): Promise<void> => {
  const claimId = getRouteParam(req, 'id');
  const claim = await getClaimForGeneralApplication(claimId, req, true);
  const applicationIndex = resolveApplicationIndex(req, claim);
  const backLinkUrl = BACK_URL;
  const cancelUrl = await getCancelUrl(claimId, claim);
  const applicationTypeOption = getByIndexOrLast(claim.generalApplication?.applicationTypes, applicationIndex)?.option;
  const applicationType = getApplicationTypeOptionByTypeAndDescription(applicationTypeOption, ApplicationTypeOptionSelection.BY_APPLICATION_TYPE);
  let value;
  if (!form) {
    if (claim.generalApplication?.addType) {
      value = (claim.generalApplication?.applicationTypes.length > 1) ? YesNo.YES : YesNo.NO;
    } else {
      value = '';
    }
    form = new GenericForm(new GenericYesNo(value));
  }
  res.render(viewPath, { form, cancelUrl, backLinkUrl, applicationType });
};

addAnotherApplicationController.get(GA_ADD_ANOTHER_APPLICATION_URL, async (req: AppRequest, res: Response, next: NextFunction) => {
  renderView(req, res).catch((error) => {
    next(error);
  });
});

addAnotherApplicationController.post(GA_ADD_ANOTHER_APPLICATION_URL, async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const form = new GenericForm(new GenericYesNo(req.body.option, 'ERRORS.GENERAL_APPLICATION.WANT_TO_ADD_ANOTHER_APPLICATION'));
    await form.validate();
    if (form.hasErrors()) {
      await renderView(req, res, form);
    } else {
      const redisKey = generateRedisKey(req);
      const claimId = getRouteParam(req, 'id');
      const claim = await getClaimForGeneralApplication(claimId, req, true);

      claim.generalApplication.addType = true;
      if (req.body.option === YesNo.YES) {
        await saveGeneralApplicationClaim(<AppRequest>req, redisKey, claim);
        const newApplicationIndex = claim.generalApplication.applicationTypes.length;
        res.redirect(constructResponseUrlWithIdParams(claimId, APPLICATION_TYPE_URL) + '?linkFrom=' + LinkFromValues.addAnotherApp + `&index=${newApplicationIndex}`);
      } else {
        let index = resolveApplicationIndex(req, claim);
        if (req.query['changeScreen'] === 'true'){
          await removeAllOtherApplications(<AppRequest>req, redisKey, claim);
          index = claim.generalApplication.applicationTypes.length - 1;
        } else {
          await saveGeneralApplicationClaim(<AppRequest>req, redisKey, claim);
        }
        res.redirect(constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_WANT_TO_UPLOAD_DOCUMENTS_URL), index));
      }
    }

  } catch (error) {
    next(error);
  }
});

export default addAnotherApplicationController;
