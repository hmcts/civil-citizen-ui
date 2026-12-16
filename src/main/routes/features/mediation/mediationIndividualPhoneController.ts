import {NextFunction, Request, RequestHandler, Response, Router} from 'express';
import {MediationIndividualPhoneNumber} from 'common/form/models/mediation/mediationIndividualPhoneNumber';
import {GenericForm} from 'common/form/models/genericForm';
import {Mediation} from 'common/models/mediation/mediation';
import {Claim} from 'common/models/claim';
import {YesNo} from 'common/form/models/yesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getCaseDataFromStore, generateRedisKey} from 'modules/draft-store/draftStoreService';
import {getMediation, saveMediation} from 'services/features/response/mediation/mediationService';
import {CAN_WE_USE_URL} from 'routes/features/mediation/urls';
import {CLAIMANT_RESPONSE_TASK_LIST_URL} from 'routes/features/claimantResponse/urls';
import {RESPONSE_TASK_LIST_URL} from 'routes/features/response/urls';
import {GenericYesNo} from 'common/form/models/genericYesNo';
import {AppRequest} from 'common/models/AppRequest';

const mediationIndividualPhoneViewPath = 'features/mediation/can-we-use';
const mediationIndividualPhoneController = Router();

async function renderView(form: GenericForm<MediationIndividualPhoneNumber>, res: Response, claimId: string): Promise<void> {
  const claim: Claim = await getCaseDataFromStore(claimId);
  res.render(mediationIndividualPhoneViewPath, { form, respondentTelNumber: (claim.isClaimantIntentionPending() ? claim.applicant1?.partyPhone?.phone : claim.respondent1?.partyPhone?.phone), pageTitle:'PAGES.MEDIATION_CAN_WE_USE.PAGE_TITLE' });
}

const getGenericForm = (mediationIndividualPhoneNumber: MediationIndividualPhoneNumber) => {
  return new GenericForm<MediationIndividualPhoneNumber>(mediationIndividualPhoneNumber);
};

const isTelephoneNumberSaved = (telephoneNumber: string, req: Request) => {
  if (!telephoneNumber) {
    return getGenericForm(new MediationIndividualPhoneNumber(YesNo.NO, req.body.mediationPhoneNumber));
  }
  return getGenericForm(new MediationIndividualPhoneNumber(req.body.option, req.body.mediationPhoneNumber));
};

mediationIndividualPhoneController.get(CAN_WE_USE_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const mediation: Mediation = await getMediation(redisKey);
    await renderView(getGenericForm(mediation.canWeUse), res, redisKey);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

mediationIndividualPhoneController.post(CAN_WE_USE_URL,
  (async (req: Request, res: Response, next: NextFunction) => {
    try {
      const redisKey = generateRedisKey(<AppRequest>req);
      const claim: Claim = await getCaseDataFromStore(redisKey);
      const mediationIndividualPhoneForm: GenericForm<MediationIndividualPhoneNumber> = isTelephoneNumberSaved(claim.isClaimantIntentionPending() ? claim.applicant1?.partyPhone?.phone : claim.respondent1?.partyPhone?.phone, req);
      await mediationIndividualPhoneForm.validate();
      if (mediationIndividualPhoneForm.hasErrors()) {
        await renderView(mediationIndividualPhoneForm, res, redisKey);
      } else {
        if (req.body.option === YesNo.YES) {
          mediationIndividualPhoneForm.model.mediationPhoneNumber = undefined;
        }
        if (claim.mediation?.mediationDisagreement) {
          await saveMediation(redisKey, new GenericYesNo(), 'mediationDisagreement');
        }
        await saveMediation(redisKey, mediationIndividualPhoneForm.model, 'canWeUse');
        res.redirect(constructResponseUrlWithIdParams(req.params.id, claim.isClaimantIntentionPending() ? CLAIMANT_RESPONSE_TASK_LIST_URL : RESPONSE_TASK_LIST_URL));
      }
    } catch (error) {
      next(error);
    }
  }) as RequestHandler);

export default mediationIndividualPhoneController;
