import {NextFunction, RequestHandler, Response, Router} from 'express';
import {deleteDraftClaim} from 'modules/draft-store/draftStoreService';
import {Claim} from 'common/models/claim';
import {AppRequest} from 'common/models/AppRequest';
import {
  CANCEL_TRIAL_ARRANGEMENTS,
  CP_FINALISE_TRIAL_ARRANGEMENTS_CONFIRMATION_URL,
  HAS_ANYTHING_CHANGED_URL,
  IS_CASE_READY_URL,
  TRIAL_ARRANGEMENTS_CHECK_YOUR_ANSWERS,
  TRIAL_ARRANGEMENTS_HEARING_DURATION,
} from 'routes/features/caseProgression/urls';
import {
  getCaseInfoContents,
  getSummarySections,
} from 'services/features/caseProgression/trialArrangements/checkAnswersService';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {
  translateDraftTrialArrangementsToCCD,
} from 'services/translation/caseProgression/trialArrangements/convertToCCDTrialArrangements';
import {getClaimById} from 'modules/utilityService';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {CaseRole} from 'form/models/caseRoles';

const checkAnswersViewPath = 'features/caseProgression/trialArrangements/check-answers';
const trialCheckAnswersController = Router();
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

const getFirstUnansweredQuestionUrl = (claim: Claim): string | undefined => {
  const trialArrangements = claim.caseRole == CaseRole.CLAIMANT
    ? claim.caseProgression?.claimantTrialArrangements
    : claim.caseProgression?.defendantTrialArrangements;
  if (!trialArrangements?.isCaseReady) {
    return IS_CASE_READY_URL;
  }
  if (!trialArrangements.hasAnythingChanged?.option) {
    return HAS_ANYTHING_CHANGED_URL;
  }
  return undefined;
};

function renderView(res: Response, claim: Claim, claimId: string, lang: string) {
  const backLinkUrl = constructResponseUrlWithIdParams(claimId, TRIAL_ARRANGEMENTS_HEARING_DURATION);
  const caseInfoContents = getCaseInfoContents(claimId, claim);
  const summarySections = getSummarySections(claimId, claim, lang);
  const cancelUrl = constructResponseUrlWithIdParams(claimId, CANCEL_TRIAL_ARRANGEMENTS);
  res.render(checkAnswersViewPath, {caseInfoContents, summarySections, backLinkUrl, cancelUrl});
}

trialCheckAnswersController.get(TRIAL_ARRANGEMENTS_CHECK_YOUR_ANSWERS,
  (  async (req: AppRequest, res: Response, next: NextFunction) => {
    try {
      const claimId = getRouteParam(req, 'id');
      const lang = req.query.lang ? req.query.lang : req.cookies.lang;
      const claim = await getClaimById(claimId, req, true);
      const unansweredQuestionUrl = getFirstUnansweredQuestionUrl(claim);
      if (unansweredQuestionUrl) {
        return res.redirect(constructResponseUrlWithIdParams(claimId, unansweredQuestionUrl));
      }

      renderView(res, claim, claimId, lang);
    } catch (error) {
      next(error);
    }
  })as RequestHandler);

trialCheckAnswersController.post(TRIAL_ARRANGEMENTS_CHECK_YOUR_ANSWERS, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimById(claimId, req, true);
    const unansweredQuestionUrl = getFirstUnansweredQuestionUrl(claim);
    if (unansweredQuestionUrl) {
      return res.redirect(constructResponseUrlWithIdParams(claimId, unansweredQuestionUrl));
    }
    const trialReadyCCD = translateDraftTrialArrangementsToCCD(claim);
    await civilServiceClient.submitTrialArrangement(claimId, trialReadyCCD, req);
    await deleteDraftClaim(req);

    res.redirect(constructResponseUrlWithIdParams(claimId, CP_FINALISE_TRIAL_ARRANGEMENTS_CONFIRMATION_URL));
  } catch (error) {
    next(error);
  }
})as RequestHandler);

export default trialCheckAnswersController;
