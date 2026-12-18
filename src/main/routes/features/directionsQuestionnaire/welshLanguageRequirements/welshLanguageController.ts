import * as express from 'express';
import {CLAIMANT_RESPONSE_TASK_LIST_URL, RESPONSE_TASK_LIST_URL, DQ_WELSH_LANGUAGE_URL} from 'routes/urls';
import {GenericForm} from 'form/models/genericForm';
import {
  getDirectionQuestionnaire,
  getDqClaim,
  saveDirectionQuestionnaire,
} from 'services/features/directionsQuestionnaire/directionQuestionnaireService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {Language} from 'models/directionsQuestionnaire/welshLanguageRequirements/language';
import {AppRequest} from 'common/models/AppRequest';
import {RequestHandler} from 'express';
import {isCarmEnabledForCase} from '../../../../app/auth/launchdarkly/launchDarklyClient';
import {getRouteParam} from 'common/utils/routeParamUtils';

const welshLanguageController = express.Router();
const welshLanguageViewPath = 'features/directionsQuestionnaire/welshLanguageRequirements/welsh-language';
const languageProperty = 'language';
const welshLanguageRequirementsProperty = 'welshLanguageRequirements';

function renderView(form: GenericForm<Language>, res: express.Response, carmEnabled: boolean): void {
  res.render(welshLanguageViewPath, {form, pageTitle: 'PAGES.WELSH_LANGUAGE.PAGE_TITLE', carmEnabled: carmEnabled});
}

welshLanguageController.get(DQ_WELSH_LANGUAGE_URL, (async (req, res, next) => {
  try {
    const directionQuestionnaire = await getDirectionQuestionnaire(<AppRequest>req);
    const caseId = getRouteParam(req, 'id');
    const claim = await getDqClaim(<AppRequest>req, caseId);

    const carmApplicable = await isCarmEnabledForCase(claim.submittedDate) && claim.isSmallClaimsTrackDQ;
    const welshLanguageRequirements = directionQuestionnaire.welshLanguageRequirements?.language
      ? new Language(directionQuestionnaire.welshLanguageRequirements.language.speakLanguage, directionQuestionnaire.welshLanguageRequirements.language.documentsLanguage)
      : new Language();
    renderView(new GenericForm(welshLanguageRequirements), res, carmApplicable);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

welshLanguageController.post(DQ_WELSH_LANGUAGE_URL, (async (req, res, next) => {
  try {
    const caseId = getRouteParam(<AppRequest>req, 'id');
    const claim = await getDqClaim(<AppRequest>req, caseId);

    const form = new GenericForm(new Language(req.body.speakLanguage, req.body.documentsLanguage));
    const carmApplicable = await isCarmEnabledForCase(claim.submittedDate);
    form.validateSync();
    if (form.hasErrors()) {
      renderView(form, res, carmApplicable);
    } else {
      await saveDirectionQuestionnaire(<AppRequest>req, form.model, languageProperty, welshLanguageRequirementsProperty);
      const redirectUrl = claim.isClaimantIntentionPending() ? CLAIMANT_RESPONSE_TASK_LIST_URL : RESPONSE_TASK_LIST_URL;
      res.redirect(constructResponseUrlWithIdParams(caseId, redirectUrl));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default welshLanguageController;
