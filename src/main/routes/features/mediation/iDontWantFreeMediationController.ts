import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {NoMediationReason} from 'form/models/mediation/noMediationReason';
import {GenericForm} from 'form/models/genericForm';
import {Mediation} from 'models/mediation/mediation';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getMediation, saveMediation} from 'services/features/response/mediation/mediationService';
import {CLAIMANT_RESPONSE_TASK_LIST_URL, DONT_WANT_FREE_MEDIATION_URL, RESPONSE_TASK_LIST_URL} from '../../urls';
import {NoMediationReasonOptions} from 'form/models/mediation/noMediationReasonOptions';
import {Claim} from 'common/models/claim';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {AppRequest} from 'common/models/AppRequest';

const iDontWantFreeMediationViewPath = 'features/mediation/i-dont-want-free-mediation';
const iDontWantFreeMediationController = Router();

function renderView(form: GenericForm<NoMediationReason>, redirectUrl: string, res: Response): void {
  res.render(iDontWantFreeMediationViewPath, {form, redirectUrl, NoMediationReasonOptions: NoMediationReasonOptions, pageTitle: 'PAGES.I_DON_T_WANT_FREE_MEDIATION.PAGE_TITLE'});
}

iDontWantFreeMediationController.get(DONT_WANT_FREE_MEDIATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim: Claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
    const redirectUrl = constructResponseUrlWithIdParams(req.params.id, claim.isClaimantIntentionPending() ? CLAIMANT_RESPONSE_TASK_LIST_URL : RESPONSE_TASK_LIST_URL);
    const mediation: Mediation = await getMediation(redisKey, <AppRequest>req);
    renderView(new GenericForm(mediation?.noMediationReason), redirectUrl, res);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

iDontWantFreeMediationController.post(DONT_WANT_FREE_MEDIATION_URL,
  (async (req: Request, res: Response, next: NextFunction) => {
    try {
      const redisKey = generateRedisKey(<AppRequest>req);
      const claim: Claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
      const redirectUrl = constructResponseUrlWithIdParams(req.params.id, claim.isClaimantIntentionPending() ? CLAIMANT_RESPONSE_TASK_LIST_URL : RESPONSE_TASK_LIST_URL);
      const noMediationReasonForm = new GenericForm(new NoMediationReason(req.body.disagreeMediationOption, req.body.otherReason));
      await noMediationReasonForm.validate();
      if (noMediationReasonForm.hasErrors()) {
        renderView(noMediationReasonForm, redirectUrl, res);
      } else {
        if (req.body.disagreeMediationOption !== NoMediationReasonOptions.OTHER) {
          noMediationReasonForm.model.otherReason = '';
        }
        await saveMediation(redisKey, noMediationReasonForm.model, 'noMediationReason', <AppRequest>req);
        res.redirect(redirectUrl);
      }
    } catch (error) {
      next(error);
    }
  }) as RequestHandler);

export default iDontWantFreeMediationController;
