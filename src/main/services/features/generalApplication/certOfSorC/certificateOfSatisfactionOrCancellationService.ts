import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {
  getClaimForGeneralApplication,
  saveGeneralApplicationClaim,
} from 'modules/draft-store/generalApplication/generalApplicationDraftManagerService';
import {CertificateOfSatisfactionOrCancellation} from 'models/generalApplication/CertificateOfSatisfactionOrCancellation';
import {Request} from 'express';
import {AppRequest} from 'models/AppRequest';
import {GeneralApplication} from 'models/generalApplication/GeneralApplication';
import {Claim} from 'models/claim';
const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('certificateOfSatisfactionOrCancellationService');

export const getCertificateOfSatisfactionOrCancellation = async (req: Request): Promise<CertificateOfSatisfactionOrCancellation> => {
  try {
    const claimId = req.params.id;
    const claim = await getClaimForGeneralApplication(claimId, req as AppRequest, true);
    if (!claim.generalApplication?.certificateOfSatisfactionOrCancellation) return new CertificateOfSatisfactionOrCancellation();
    return claim.generalApplication.certificateOfSatisfactionOrCancellation;
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export const saveCertificateOfSatisfactionOrCancellation = async (req: Request, value: any, propertyName: keyof CertificateOfSatisfactionOrCancellation): Promise<void> => {
  try {
    const claimId = req.params.id;
    const redisKey = generateRedisKey(<AppRequest>req);
    const claim = await getClaimForGeneralApplication(claimId, req as AppRequest, true);
    if (!claim.generalApplication) {
      claim.generalApplication = new GeneralApplication();
    }
    if (!claim.generalApplication.certificateOfSatisfactionOrCancellation) {
      claim.generalApplication.certificateOfSatisfactionOrCancellation = new CertificateOfSatisfactionOrCancellation();
    }
    const resetClaim = resetPaymentEvidenceData(claim, propertyName);
    resetClaim.generalApplication.certificateOfSatisfactionOrCancellation[propertyName] = value;

    await saveGeneralApplicationClaim(req as AppRequest, redisKey, resetClaim);
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

function resetPaymentEvidenceData(claim: Claim, propertyName: keyof CertificateOfSatisfactionOrCancellation) {
  if (propertyName === 'debtPaymentEvidence') {
    delete claim.generalApplication.certificateOfSatisfactionOrCancellation?.debtPaymentEvidence;
    if(claim.generalApplication.uploadEvidenceForApplication) {
      claim.generalApplication.uploadEvidenceForApplication = [];
    }
  }
  return claim;
}
