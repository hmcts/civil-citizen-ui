import {Router, Response} from 'express';
import {constructResponseUrlWithIdParams} from '../../../common/utils/urlFormatter';
import {
  DQ_COURT_LOCATION_URL,
  SUPPORT_REQUIRED_URL,
} from '../../urls';
import {GenericForm} from '../../../common/form/models/genericForm';
import {saveDirectionQuestionnaire} from '../../../services/features/directionsQuestionnaire/directionQuestionnaireService';
import {
  generatePeopleListWithSelectedValues,
  getSupportRequired,
  getSupportRequiredForm,
} from '../../../services/features/directionsQuestionnaire/supportRequiredService';
import {SupportRequiredList} from 'common/models/directionsQuestionnaire/supportRequired';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {AppRequest} from 'common/models/AppRequest';
import {isCarmEnabledForCase} from '../../../app/auth/launchdarkly/launchDarklyClient';

const supportRequiredController = Router();
const supportRequiredViewPath = 'features/directionsQuestionnaire/support-required-list';
const dqPropertyName = 'supportRequiredList';
const dqParentName = 'hearing';

async function renderView(form: GenericForm<SupportRequiredList>, claimId: string, lang: string, res: Response, carmEnabled: boolean, req: AppRequest) {
  const selectedNames = form.model?.items?.map(item => item.fullName);
  const peopleLists = await generatePeopleListWithSelectedValues(claimId, selectedNames, lang, req);
  const claim = await readClaimantResponseClaim(req, claimId);
  res.render(supportRequiredViewPath, { form, peopleLists, isDefendant: claim.isDefendantNotResponded(),
    pageTitle: 'PAGES.SUPPORT_REQUIRED.PAGE_TITLE', carmEnabled: carmEnabled});
}

supportRequiredController.get(SUPPORT_REQUIRED_URL, async (req, res, next) => {
  try {
    const lang = req.query.lang ? req.query.lang : req.cookies.lang;
    const redisKey = generateRedisKey(req as unknown as AppRequest);
    const claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);
    const carmApplicable = await isCarmEnabledForCase(claim.submittedDate) && claim.isSmallClaimsTrackDQ;
    const supportRequiredList = await getSupportRequired(redisKey, req as unknown as AppRequest);
    const form = new GenericForm(supportRequiredList);
    await renderView(form, redisKey, lang, res, carmApplicable, req as unknown as AppRequest);
  } catch (error) {
    next(error);
  }
});

supportRequiredController.post(SUPPORT_REQUIRED_URL, async (req, res, next) => {
  try {
    const claimId = req.params.id;
    const redisKey = generateRedisKey(req as unknown as AppRequest);
    const claim = await readClaimantResponseClaim(req as unknown as AppRequest, redisKey);
    const carmApplicable = await isCarmEnabledForCase(claim.submittedDate) && claim.isSmallClaimsTrackDQ;
    const supportRequiredList = getSupportRequiredForm(req);
    const form = new GenericForm(supportRequiredList);
    form.validateSync();
    if (form.hasErrors()) {
      const lang = req.query.lang ? req.query.lang : req.cookies.lang;
      await renderView(form, redisKey, lang, res, carmApplicable, req as unknown as AppRequest);
    } else {
      await saveDirectionQuestionnaire(redisKey, form.model, dqPropertyName, dqParentName, req as unknown as AppRequest);
      res.redirect(constructResponseUrlWithIdParams(claimId, DQ_COURT_LOCATION_URL));
    }
  } catch (error) {
    next(error);
  }
});

export default supportRequiredController;
