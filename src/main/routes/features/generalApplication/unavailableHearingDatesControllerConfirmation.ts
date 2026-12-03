import {NextFunction, Router, Response, Request, RequestHandler} from 'express';
import {
  GA_UNAVAILABILITY_CONFIRMATION_URL,
  GA_UNAVAILABLE_HEARING_DATES_URL,
  GA_HEARING_SUPPORT_URL, BACK_URL,
} from '../../urls';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {
  constructResponseUrlWithIdParams,
  constructUrlWithIndex,
} from 'common/utils/urlFormatter';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  getCancelUrl,
  getDynamicHeaderForMultipleApplications,
  resolveApplicationIndex,
  saveUnavailabilityDatesConfirmation,
} from 'services/features/generalApplication/generalApplicationService';
import {Claim} from 'models/claim';
import {YesNo} from 'form/models/yesNo';
import {AppRequest} from 'models/AppRequest';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getRouteParam} from 'common/utils/routeParamUtils';

const viewPath = 'features/generalApplication/unavailable-dates-confirmation.njk';
const gaUnavailabilityDatesConfirmationController = Router();

const renderView = async (claimId: string, claim: Claim, form: GenericForm<GenericYesNo>, res: Response, req: Request, index: number) => {
  const cancelUrl = await getCancelUrl(claimId, claim);
  const backLinkUrl = BACK_URL;
  res.render(viewPath, {
    form,
    backLinkUrl,
    cancelUrl,
    headerTitle: getDynamicHeaderForMultipleApplications(claim),
    index});
};

gaUnavailabilityDatesConfirmationController.get(GA_UNAVAILABILITY_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const index  = resolveApplicationIndex(req, claim);
    const form = new GenericForm(new GenericYesNo(claim.generalApplication?.hasUnavailableDatesHearing));
    await renderView(claimId, claim, form, res, req, index);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

gaUnavailabilityDatesConfirmationController.post(GA_UNAVAILABILITY_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const optionSelected = req.body.option;
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const index  = resolveApplicationIndex(req, claim);
    const form = new GenericForm(new GenericYesNo(optionSelected, 'ERRORS.GENERAL_APPLICATION.ERROR_UNAVAILABLE_DATE_CONFIRMATION'));
    await form.validate();
    if (form.hasErrors()) {
      await renderView(claimId, claim, form, res, req, index);
    } else {
      const redisKey = generateRedisKey(<AppRequest>req);
      let redirectUrl;
      if (optionSelected === YesNo.NO){
        redirectUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_HEARING_SUPPORT_URL), index);
      } else {
        redirectUrl = constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, GA_UNAVAILABLE_HEARING_DATES_URL), index);
      }
      await saveUnavailabilityDatesConfirmation(<AppRequest>req, redisKey, optionSelected);
      res.redirect(redirectUrl);
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default gaUnavailabilityDatesConfirmationController;
