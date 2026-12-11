import {AppRequest} from 'models/AppRequest';
import {generateRedisKey} from 'modules/draft-store/draftStoreService';
import {deleteClaimantResponseDraft, readClaimantResponseClaim} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreService';
import {getRouteParam} from 'common/utils/routeParamUtils';
import config from 'config';
import {CivilServiceClient} from 'client/civilServiceClient';
import {Claim} from 'models/claim';
import {translateClaimantResponseDJToCCD} from 'services/translation/claimantResponse/ccdTranslation';
import {YesNo} from 'form/models/yesNo';
import {CitizenDate} from 'form/models/claim/claimant/citizenDate';
import {
  translateClaimantResponseRequestDefaultJudgementByAdmissionToCCD,
} from 'services/translation/claimantResponse/ccdRequestJudgementTranslation';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('partialAdmissionService');

const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);

export const submitClaimantResponse = async (req: AppRequest, judgmentBufferEnabled = false): Promise<Claim> => {
  try {
    const claimId = getRouteParam(req, 'id');
    const claim = await readClaimantResponseClaim(req, generateRedisKey(req as unknown as AppRequest));
    setRespondentDateOfBirth(claim);
    const claimFee = convertToPoundsFilter(claim.claimFee?.calculatedAmountInPence);
    if (claim.isClaimantIntentionPending() || claim.isAllFinalOrdersIssued()) {
      const ccdResponseForRequestDefaultJudgement = await translateClaimantResponseRequestDefaultJudgementByAdmissionToCCD(claim, claimFee, req);
      const submitted = await civilServiceClient.submitClaimantResponseForRequestJudgementAdmission(claimId, ccdResponseForRequestDefaultJudgement, req);
      await deleteClaimantResponseDraft(req, claimId);
      return submitted;
    }
    const ccdResponse = await translateClaimantResponseDJToCCD(claim, judgmentBufferEnabled);
    logger.info('Translation claimant response sent to civil-service - submit event');
    const submitted = await civilServiceClient.submitClaimantResponseDJEvent(claimId, ccdResponse, req);
    await deleteClaimantResponseDraft(req, claimId);
    return submitted;
  } catch (err) {
    logger.error(err);
    throw err;
  }
};

const setRespondentDateOfBirth = (claim: Claim) => {
  if(!claim.isBusiness()){
    if(!claim.respondent1?.dateOfBirth && claim.claimantResponse?.ccjRequest?.defendantDOB?.option === YesNo.YES){
      claim.respondent1.dateOfBirth = new CitizenDate();
      claim.respondent1.dateOfBirth.date = claim.claimantResponse.ccjRequest.defendantDOB.dob.dateOfBirth;
    }
  }
};
