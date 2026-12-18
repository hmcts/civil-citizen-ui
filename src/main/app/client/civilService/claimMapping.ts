import type {Claim} from 'common/models/claim';
import type {CivilClaimResponse} from 'common/models/civilClaimResponse';
import {translateCCDCaseDataToCUIModel} from 'services/translation/convertToCUI/cuiTranslation';

export const convertCaseToClaim = (caseDetails: CivilClaimResponse): Claim => {
  const claim: Claim = translateCCDCaseDataToCUIModel(caseDetails.case_data);
  claim.ccdState = caseDetails.state;
  claim.id = caseDetails.id?.toString();
  claim.lastModifiedDate = caseDetails.last_modified;
  return claim;
};
