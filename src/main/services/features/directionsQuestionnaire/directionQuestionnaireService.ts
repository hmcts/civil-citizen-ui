import {AppRequest} from 'common/models/AppRequest';
import {getCaseDataFromStore} from 'modules/draft-store/draftStoreService';
import {
  persistClaimantResponseClaim,
  readClaimantResponseClaim,
} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {DirectionQuestionnaire} from 'models/directionsQuestionnaire/directionQuestionnaire';
import {GenericYesNo} from 'form/models/genericYesNo';
import {DirectionQuestionnaireErrorMessages} from 'form/models/directionQuestionnaireErrorMessages';
import {ClaimantResponse} from 'common/models/claimantResponse';
import {ConfirmYourDetailsEvidence} from 'form/models/confirmYourDetailsEvidence';
import {getGenericOptionForm} from 'services/genericForm/genericFormService';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('directionQuestionnaireService');

const loadClaim = async (claimId: string, req?: AppRequest) =>
  req ? readClaimantResponseClaim(req, claimId) : getCaseDataFromStore(claimId);

const getDirectionQuestionnaire = async (claimId: string, req?: AppRequest): Promise<DirectionQuestionnaire> => {
  try {
    const claim = await loadClaim(claimId, req);
    if (claim.isClaimantIntentionPending()) {
      return claim.claimantResponse?.directionQuestionnaire ? claim.claimantResponse.directionQuestionnaire : new DirectionQuestionnaire();
    }
    return (claim?.directionQuestionnaire) ? claim.directionQuestionnaire : new DirectionQuestionnaire();
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

const getGenericOption = async (claimId: string, directionQuestionnairePropertyName: string, parentPropertyName?: string, req?: AppRequest): Promise<GenericYesNo> => {
  try {
    const caseData = await loadClaim(claimId, req);
    let directionQuestionnaire: any = caseData?.directionQuestionnaire ? caseData.directionQuestionnaire : new DirectionQuestionnaire();
    if (caseData.isClaimantIntentionPending()) {
      directionQuestionnaire = caseData?.claimantResponse?.directionQuestionnaire ? caseData.claimantResponse.directionQuestionnaire : new DirectionQuestionnaire();
    }
    if (parentPropertyName && directionQuestionnaire[parentPropertyName] && directionQuestionnaire[parentPropertyName][directionQuestionnairePropertyName]) {
      return directionQuestionnaire[parentPropertyName][directionQuestionnairePropertyName];
    } else if (!parentPropertyName && directionQuestionnaire[directionQuestionnairePropertyName]) {
      return directionQuestionnaire[directionQuestionnairePropertyName];
    } else {
      return getGenericOptionForm(undefined,directionQuestionnairePropertyName,DirectionQuestionnaireErrorMessages);
    }
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

const getGenericOptionFormDirectionQuestionnaire = (option: string, propertyName: string): GenericYesNo => {
  return getGenericOptionForm(option,propertyName,DirectionQuestionnaireErrorMessages);
};

const getConfirmYourDetailsEvidenceForm = (body: any): ConfirmYourDetailsEvidence => {
  return new ConfirmYourDetailsEvidence(body.firstName,
    body.lastName,
    body.emailAddress,
    body.phoneNumber,
    body.jobTitle);
};

const saveDirectionQuestionnaire = async (claimId: string, value: any, directionQuestionnairePropertyName: string, parentPropertyName?: string, req?: AppRequest): Promise<void> => {
  try {
    const claim: any = await loadClaim(claimId, req);

    if (claim.isClaimantIntentionPending() && !claim.claimantResponse) {
      claim.claimantResponse = new ClaimantResponse();
    }
    const baseProperty = claim.isClaimantIntentionPending() ? claim.claimantResponse : claim;

    if (baseProperty?.directionQuestionnaire) {
      if (parentPropertyName && baseProperty.directionQuestionnaire[parentPropertyName]) {
        baseProperty.directionQuestionnaire[parentPropertyName][directionQuestionnairePropertyName] = value;
      } else if (parentPropertyName && !baseProperty.directionQuestionnaire[parentPropertyName]) {
        baseProperty.directionQuestionnaire[parentPropertyName] = {[directionQuestionnairePropertyName]: value};
      } else {
        baseProperty.directionQuestionnaire[directionQuestionnairePropertyName] = value;
      }
    } else {
      const directionQuestionnaire: any = new DirectionQuestionnaire();
      if (parentPropertyName) {
        directionQuestionnaire[parentPropertyName] = {[directionQuestionnairePropertyName]: value};
      } else {
        directionQuestionnaire[directionQuestionnairePropertyName] = value;
      }
      baseProperty.directionQuestionnaire = directionQuestionnaire;
    }
    await persistClaimantResponseClaim(req, claimId, claim);
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

const getConfirmYourDetailsEvidence = async (claimId: string, directionQuestionnairePropertyName: string, parentPropertyName?: string, req?: AppRequest): Promise<ConfirmYourDetailsEvidence> => {
  try {
    const claim = await loadClaim(claimId, req);
    let directionQuestionnaire: any;
    if (claim.isClaimantIntentionPending()) {
      directionQuestionnaire = claim.claimantResponse?.directionQuestionnaire ? claim.claimantResponse.directionQuestionnaire : new DirectionQuestionnaire();
    } else {
      directionQuestionnaire = claim?.directionQuestionnaire ? claim.directionQuestionnaire : new DirectionQuestionnaire();
    }
    if (parentPropertyName && directionQuestionnaire[parentPropertyName] && directionQuestionnaire[parentPropertyName][directionQuestionnairePropertyName]) {
      return directionQuestionnaire[parentPropertyName][directionQuestionnairePropertyName];
    } else if (!parentPropertyName && directionQuestionnaire[directionQuestionnairePropertyName]) {
      return directionQuestionnaire[directionQuestionnairePropertyName];
    } else {
      return new ConfirmYourDetailsEvidence();
    }
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export {
  getDirectionQuestionnaire,
  saveDirectionQuestionnaire,
  getGenericOption,
  getGenericOptionFormDirectionQuestionnaire,
  getConfirmYourDetailsEvidence,
  getConfirmYourDetailsEvidenceForm,
};
