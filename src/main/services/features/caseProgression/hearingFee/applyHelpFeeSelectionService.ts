import {AppRequest} from 'models/AppRequest';
import {YesNo} from 'form/models/yesNo';
import {APPLY_HELP_WITH_FEES} from 'routes/urls';
import {GenericYesNo} from 'form/models/genericYesNo';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {getRedirectUrlCommon, updateHearingFeeDraft} from './paymentServiceUtils';
import {FeeType} from 'form/models/helpWithFees/feeType';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('ApplyHelpFeeSelectionService');

export const getRedirectUrl = async (claimId: string, selection: GenericYesNo, req: AppRequest): Promise<string> => {
  try {
    let redirectUrl;
    if (selection.option === YesNo.NO) {
      redirectUrl = await getRedirectUrlCommon(claimId, req);
    } else {
      redirectUrl = constructResponseUrlWithIdParams(claimId, APPLY_HELP_WITH_FEES);
    }

    await updateHearingFeeDraft(req, claim => {
      claim.caseProgression = {...claim.caseProgression, hearingFeeHelpSelection: selection};
      claim.feeTypeHelpRequested = FeeType.HEARING;
    });
    return redirectUrl;
  } catch (error) {
    logger.error(error);
    throw error;
  }
};
