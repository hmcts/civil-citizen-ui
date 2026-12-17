import {AppRequest} from 'common/models/AppRequest';
import {getCaseDataFromStore} from '../../../modules/draft-store/draftStoreService';
import {readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {ExpertDetails} from '../../../common/models/directionsQuestionnaire/experts/expertDetails';
import {ExpertDetailsList} from '../../../common/models/directionsQuestionnaire/experts/expertDetailsList';
import {toNumber} from 'lodash';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('supportRequiredService');

export const getExpertDetails = async (claimId: string, req?: AppRequest): Promise<ExpertDetailsList> => {
  try {
    const case_data = req ? await readClaimantResponseClaim(req, claimId) : await getCaseDataFromStore(claimId);
    if (case_data.isClaimantIntentionPending()) {
      return case_data.claimantResponse?.directionQuestionnaire?.experts?.expertDetailsList
        ? case_data.claimantResponse.directionQuestionnaire.experts.expertDetailsList
        : new ExpertDetailsList([new ExpertDetails()]);
    }
    return case_data.directionQuestionnaire?.experts?.expertDetailsList
      ? case_data.directionQuestionnaire.experts.expertDetailsList
      : new ExpertDetailsList([new ExpertDetails()]);
  } catch (error) {
    logger.error(error);
    throw error;
  }
};

export const getExpertDetailsForm = (items: ExpertDetails[]): ExpertDetailsList => {
  return new ExpertDetailsList(items.map((expertDetail: ExpertDetails) => new ExpertDetails(
    expertDetail.firstName,
    expertDetail.lastName,
    expertDetail.emailAddress,
    expertDetail.phoneNumber,
    expertDetail.whyNeedExpert,
    expertDetail.fieldOfExpertise,
    toNumber(expertDetail.estimatedCost),
  )));
};

