import {NextFunction, Router, Response, Request, RequestHandler} from 'express';
import {
  MEDIATION_ALTERNATIVE_PHONE_URL,
  MEDIATION_EMAIL_CONFIRMATION_URL, MEDIATION_PHONE_CONFIRMATION_URL,
} from '../../urls';
import {GenericForm} from 'form/models/genericForm';
import {GenericYesNo} from 'form/models/genericYesNo';
import {
  getMediationCarm,
  saveMediationCarm,
} from 'services/features/response/mediation/mediationService';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {PartyPhone} from 'models/PartyPhone';
import {t} from 'i18next';
import {YesNo} from 'form/models/yesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';

const emailMediationConfirmationViewPath = 'features/common/yes-no-common-page';
const emailMediationConfirmationController = Router();
const MEDIATION_EMAIL_CONFIRMATION_PAGE = 'PAGES.MEDIATION_PHONE_CONFIRMATION.';

const renderView = (form: GenericForm<GenericYesNo>, res: Response, req: Request, partyPhone: string, formatValues?: { keyError: string, keyToReplace: string, valueToReplace: string }[]): void => {
  const lang = req.query.lang ? req.query.lang : req.cookies.lang;
  const pageTitle = `${MEDIATION_EMAIL_CONFIRMATION_PAGE}PAGE_TITLE`;
  const pageText = t(`${MEDIATION_EMAIL_CONFIRMATION_PAGE}PAGE_TEXT`, {lng: lang, partyPhone: partyPhone});
  const variation = {
    yes : 'COMMON.VARIATION_7.YES',
    no: 'COMMON.VARIATION_7.NO',
  };

  res.render(emailMediationConfirmationViewPath, {form, pageTitle, pageText, variation, isCarm: true, formatValues});
};

const partyPhoneValue = (partyPhone?: PartyPhone | string): string => {
  if (!partyPhone) {
    return '';
  }
  return typeof partyPhone === 'string' ? partyPhone : partyPhone.phone || '';
};

const getPartyPhone = (claim: Claim, isClaimantResponse: boolean): string => {
  const party = isClaimantResponse ? claim.applicant1 : claim.respondent1;
  const directPartyPhone = partyPhoneValue(party?.partyPhone);
  if (directPartyPhone) {
    return directPartyPhone;
  }
  if (!isClaimantResponse) {
    return '';
  }

  const companyTelephoneNumber = claim.claimantResponse?.mediation?.companyTelephoneNumber;
  const companyPhone = companyTelephoneNumber?.option === YesNo.YES
    ? companyTelephoneNumber?.mediationPhoneNumberConfirmation
    : companyTelephoneNumber?.mediationPhoneNumber;
  if (companyPhone) {
    return companyPhone;
  }

  return claim.claimantResponse?.mediation?.canWeUse?.mediationPhoneNumber || '';
};

emailMediationConfirmationController.get(MEDIATION_PHONE_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
    const isClaimantResponse = claim.isClaimantIntentionPending();
    const partyPhone = getPartyPhone(claim, isClaimantResponse);
    const mediation = await getMediationCarm(redisKey, <AppRequest>req);
    const form = new GenericForm(new GenericYesNo(mediation.isMediationPhoneCorrect?.option));
    renderView(form, res, req, partyPhone);
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

emailMediationConfirmationController.post(MEDIATION_PHONE_CONFIRMATION_URL, (async (req, res, next: NextFunction) => {
  try {
    const redisKey = generateRedisKey(<AppRequest>req);
    const claimId = req.params.id;
    const claim = await readClaimantResponseClaim(<AppRequest>req, redisKey);
    const isClaimantResponse = claim.isClaimantIntentionPending();
    const messageKey = isClaimantResponse
      ? 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_CLAIMANT'
      : 'ERRORS.MEDIATION_PHONE_CONFIRMATION_REQUIRED_RESPONDENT';
    const form = new GenericForm(new GenericYesNo(req.body.option, messageKey));
    await form.validate();
    if (form.hasErrors()) {
      const partyPhone = getPartyPhone(claim, isClaimantResponse);
      const formatValues = [{
        keyError: messageKey,
        keyToReplace: isClaimantResponse ? '[number]' : '[phone number]',
        valueToReplace: partyPhone,
      }];
      renderView(form, res, req, partyPhone, formatValues);
    } else {
      await saveMediationCarm(redisKey, form.model, 'isMediationPhoneCorrect', <AppRequest>req);
      (req.body.option === YesNo.NO) ? res.redirect(constructResponseUrlWithIdParams(claimId, MEDIATION_ALTERNATIVE_PHONE_URL))
        : res.redirect(constructResponseUrlWithIdParams(claimId, MEDIATION_EMAIL_CONFIRMATION_URL));
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default emailMediationConfirmationController;
