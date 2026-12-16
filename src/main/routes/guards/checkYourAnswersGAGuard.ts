import {Claim} from 'common/models/claim';
import {constructResponseUrlWithIdParams, constructUrlWithIndex} from 'common/utils/urlFormatter';
import {NextFunction, Request, Response} from 'express';
import {getClaimForGeneralApplication} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {
  GA_AGREEMENT_FROM_OTHER_PARTY_URL,
  GA_APPLICATION_COSTS_URL,
  GA_HEARING_ARRANGEMENTS_GUIDANCE_URL,
  GA_HEARING_CONTACT_DETAILS_URL,
  GA_REQUESTING_REASON_URL,
  GA_UNAVAILABILITY_CONFIRMATION_URL,
  GA_UNAVAILABLE_HEARING_DATES_URL,
  GA_UPLOAD_DOCUMENTS_URL,
  GA_UPLOAD_N245_FORM_URL,
  GA_WANT_TO_UPLOAD_DOCUMENTS_URL,
  INFORM_OTHER_PARTIES_URL,
  ORDER_JUDGE_URL,
} from 'routes/urls';
import {
  ApplicationType,
  ApplicationTypeOption,
  getDuplicateApplicationTypeIndex,
  getInvalidApplicationTypeIndex,
} from 'models/generalApplication/applicationType';
import {YesNo} from 'form/models/yesNo';
import {getRouteParam} from 'common/utils/routeParamUtils';
import {
  applicationTypeErrorUrl,
  duplicateApplicationTypeErrorUrl,
} from 'routes/guards/generalApplication/applicationTypeGuard';

export const checkYourAnswersGAGuard = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await getClaimForGeneralApplication(claimId, req, true);
    const applicationTypes = claim.generalApplication?.applicationTypes || [];

    if (!applicationTypes.length) return res.redirect(applicationTypeErrorUrl(claimId));
    const invalidApplicationTypeIndex = getInvalidApplicationTypeIndex(applicationTypes);
    if (invalidApplicationTypeIndex >= 0) {
      return res.redirect(applicationTypeErrorUrl(claimId, invalidApplicationTypeIndex));
    }
    const duplicateApplicationTypeIndex = getDuplicateApplicationTypeIndex(applicationTypes);
    if (duplicateApplicationTypeIndex >= 0) {
      return res.redirect(duplicateApplicationTypeErrorUrl(claimId, duplicateApplicationTypeIndex));
    }

    const incompleteJourneyUrl = getIncompleteJourneyUrl(claimId, claim, applicationTypes);
    return incompleteJourneyUrl ? res.redirect(incompleteJourneyUrl) : next();
  } catch (error) {
    return next(error);
  }
};

const indexedUrl = (claimId: string, url: string, index: number): string =>
  constructUrlWithIndex(constructResponseUrlWithIdParams(claimId, url), index);

const hasApplicationType = (applicationTypes: ApplicationType[], applicationTypeOption: ApplicationTypeOption): boolean =>
  applicationTypes.some(applicationType => applicationType.option === applicationTypeOption);

const incompleteApplicationSetupUrl = (claimId: string, claim: Claim, applicationTypes: ApplicationType[]): string | undefined => {
  const generalApp = claim.generalApplication;
  const lastApplicationIndex = applicationTypes.length - 1;
  if (!generalApp?.agreementFromOtherParty) {
    return indexedUrl(claimId, GA_AGREEMENT_FROM_OTHER_PARTY_URL, 0);
  }

  const canSkipInformOtherParties = hasApplicationType(applicationTypes, ApplicationTypeOption.VARY_PAYMENT_TERMS_OF_JUDGMENT)
    || hasApplicationType(applicationTypes, ApplicationTypeOption.SETTLE_BY_CONSENT);
  if (generalApp.agreementFromOtherParty === YesNo.NO && !canSkipInformOtherParties && !generalApp.informOtherParties?.option) {
    return indexedUrl(claimId, INFORM_OTHER_PARTIES_URL, 0);
  }
  if (!generalApp.applicationFee) {
    return indexedUrl(claimId, GA_APPLICATION_COSTS_URL, lastApplicationIndex);
  }
  if (!claim.isClaimant()
    && applicationTypes.length === 1
    && applicationTypes[0].option === ApplicationTypeOption.VARY_PAYMENT_TERMS_OF_JUDGMENT
    && !generalApp.uploadN245Form) {
    return indexedUrl(claimId, GA_UPLOAD_N245_FORM_URL, 0);
  }
  return undefined;
};

const incompleteOrderJudgeUrl = (claimId: string, claim: Claim, applicationTypes: ApplicationType[]): string | undefined => {
  const generalApp = claim.generalApplication;
  if (hasApplicationType(applicationTypes, ApplicationTypeOption.VARY_PAYMENT_TERMS_OF_JUDGMENT)) {
    return undefined;
  }
  for (const [index] of applicationTypes.entries()) {
    if (!generalApp.orderJudges?.[index]?.text) {
      return indexedUrl(claimId, ORDER_JUDGE_URL, index);
    }
    if (!generalApp.requestingReasons?.[index]?.text) {
      return indexedUrl(claimId, GA_REQUESTING_REASON_URL, index);
    }
  }
  return undefined;
};

const incompleteHearingUrl = (claimId: string, claim: Claim, applicationTypes: ApplicationType[]): string | undefined => {
  const generalApp = claim.generalApplication;
  const lastApplicationIndex = applicationTypes.length - 1;
  if (!generalApp.wantToUploadDocuments) {
    return indexedUrl(claimId, GA_WANT_TO_UPLOAD_DOCUMENTS_URL, lastApplicationIndex);
  }
  if (generalApp.wantToUploadDocuments === YesNo.YES && !generalApp.uploadEvidenceForApplication?.length) {
    return indexedUrl(claimId, GA_UPLOAD_DOCUMENTS_URL, lastApplicationIndex);
  }
  if (!generalApp.hearingArrangement?.option?.length || !generalApp.hearingArrangement.reasonForPreferredHearingType) {
    return indexedUrl(claimId, GA_HEARING_ARRANGEMENTS_GUIDANCE_URL, lastApplicationIndex);
  }
  if (!generalApp.hearingContactDetails) {
    return indexedUrl(claimId, GA_HEARING_CONTACT_DETAILS_URL, lastApplicationIndex);
  }
  if (!generalApp.hasUnavailableDatesHearing) {
    return indexedUrl(claimId, GA_UNAVAILABILITY_CONFIRMATION_URL, lastApplicationIndex);
  }
  if (generalApp.hasUnavailableDatesHearing === YesNo.YES && !generalApp.unavailableDatesHearing?.items?.length) {
    return indexedUrl(claimId, GA_UNAVAILABLE_HEARING_DATES_URL, lastApplicationIndex);
  }
  return undefined;
};

const getIncompleteJourneyUrl = (claimId: string, claim: Claim, applicationTypes: ApplicationType[]): string | undefined =>
  incompleteApplicationSetupUrl(claimId, claim, applicationTypes)
  ?? incompleteOrderJudgeUrl(claimId, claim, applicationTypes)
  ?? incompleteHearingUrl(claimId, claim, applicationTypes);
