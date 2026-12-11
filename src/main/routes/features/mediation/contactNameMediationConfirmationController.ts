import {NextFunction, Router, Response, Request, RequestHandler} from 'express';
import {
  MEDIATION_ALTERNATIVE_CONTACT_PERSON_URL,
  MEDIATION_CONTACT_PERSON_CONFIRMATION_URL, MEDIATION_PHONE_CONFIRMATION_URL,
} from '../../urls';
import {GenericForm} from 'form/models/genericForm';
import {
  getMediationCarm,
  saveMediationCarm,
} from 'services/features/response/mediation/mediationService';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {t} from 'i18next';
import {YesNo} from 'form/models/yesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {GenericYesNoCarmContactPersonConfirmation} from 'form/models/genericYesNoCarmContactPersonConfirmation';

const contactNameMediationConfirmationViewPath = 'features/common/yes-no-common-page';
const contactNameMediationConfirmationController = Router();
const MEDIATION_CONTACT_PERSON_CONFIRMATION_PAGE = 'PAGES.MEDIATION_CONTACT_PERSON_CONFIRMATION.';

const renderView = (form: GenericForm<GenericYesNoCarmContactPersonConfirmation>, res: Response, req: Request, partyContactPerson: string): void => {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const pageTitle = `${MEDIATION_CONTACT_PERSON_CONFIRMATION_PAGE}PAGE_TITLE`;
  const pageText = t(`${MEDIATION_CONTACT_PERSON_CONFIRMATION_PAGE}PAGE_TEXT`, { lng: lang, partyContactPerson: partyContactPerson });
  res.render(contactNameMediationConfirmationViewPath, { form, pageTitle, pageText, isCarm: true});
};

const getPartyContactPerson = (claim: Claim, isClaimantResponse: boolean): string => {
  if (isClaimantResponse) {
    return claim.applicant1AdditionalLipPartyDetails.contactPerson;
  }
  return claim.respondent1.partyDetails.contactPerson;
};

contactNameMediationConfirmationController.get(MEDIATION_CONTACT_PERSON_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
    const isClaimantResponse = claim.isClaimantIntentionPending();
    const contactPerson = getPartyContactPerson(claim, isClaimantResponse);
    const mediationCarm = await getMediationCarm(redisKey, <AppRequest>req);
    const form = new GenericForm(new GenericYesNoCarmContactPersonConfirmation(mediationCarm.isMediationContactNameCorrect?.option));
    renderView(form, res,req, contactPerson);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

contactNameMediationConfirmationController.post(MEDIATION_CONTACT_PERSON_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const claimId = req.params.id;
    const claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
    const isClaimantResponse = claim.isClaimantIntentionPending();
    const form = new GenericForm(new GenericYesNoCarmContactPersonConfirmation(req.body.option));
    await form.validate();
    if (form.hasErrors()) {
      const contactPerson = getPartyContactPerson(claim, isClaimantResponse);
      renderView(form, res, req, contactPerson);
    } else {
      await saveMediationCarm(redisKey, form.model, 'isMediationContactNameCorrect', <AppRequest>req);
      (req.body.option === YesNo.NO) ? res.redirect(constructResponseUrlWithIdParams(claimId, MEDIATION_ALTERNATIVE_CONTACT_PERSON_URL))
        : res.redirect(constructResponseUrlWithIdParams(claimId, MEDIATION_PHONE_CONFIRMATION_URL));
    }
  } catch (error) {
    next(error);
  }

}) as RequestHandler);

export default contactNameMediationConfirmationController;
