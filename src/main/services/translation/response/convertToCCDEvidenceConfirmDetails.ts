import {ConfirmYourDetailsEvidence} from 'form/models/confirmYourDetailsEvidence';
import {CCDEvidenceConfirmDetails} from 'models/ccdResponse/ccdEvidenceConfirmDetails';

export const convertToCCDEvidenceConfirmDetails = (confirmDetails?: ConfirmYourDetailsEvidence): CCDEvidenceConfirmDetails | undefined => {
  if (confirmDetails?.firstName) {
    return {
      firstName: confirmDetails.firstName,
      lastName: confirmDetails.lastName,
      email: confirmDetails.emailAddress,
      phone:  confirmDetails.phoneNumber?.toString(),
      jobTitle: confirmDetails.jobTitle,
    };
  }
  return undefined;
};
