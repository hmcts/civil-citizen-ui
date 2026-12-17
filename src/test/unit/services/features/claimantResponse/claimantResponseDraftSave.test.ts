import {AppRequest} from 'common/models/AppRequest';
import {Claim} from 'models/claim';
import {CaseState} from 'form/models/claimDetails';
import {ClaimantResponse} from 'models/claimantResponse';
import {Party} from 'models/party';
import {YesNo} from 'form/models/yesNo';
import {saveDraftClaim} from 'modules/draft-store/draftStoreService';
import {isDraftClaimantResponseDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {
  getDraftResponseForCaseFromDb,
  updateDraftResponseInDb,
} from 'modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService';
import {saveClaimantResponse} from 'services/features/claimantResponse/claimantResponseService';

jest.mock('modules/draft-store/draftStoreService', () => ({
  getCaseDataFromStore: jest.fn(),
  saveDraftClaim: jest.fn(),
  getDraftClaimFromStore: jest.fn(),
}));

jest.mock('app/auth/launchdarkly/launchDarklyClient', () => ({
  isDraftClaimantResponseDatabaseEnabled: jest.fn(),
}));

jest.mock('modules/draft-store/claimantResponse/claimantResponseDraftStoreDbService', () => ({
  getDraftResponseForCaseFromDb: jest.fn(),
  updateDraftResponseInDb: jest.fn(),
  createOrLoadDraftResponseInDraftStoreDb: jest.fn(),
  deleteDraftResponseFromDb: jest.fn(),
}));

describe('saveClaimantResponse durable draft', () => {
  it('does not call saveDraftClaim when the database flag is on', async () => {
    const claim = new Claim();
    claim.applicant1 = new Party();
    claim.ccdState = CaseState.AWAITING_APPLICANT_INTENTION;
    claim.claimantResponse = new ClaimantResponse();
    const raw = {
      draftId: 'draft-1',
      payload: claim as unknown as Record<string, unknown>,
      createdAt: '',
      updatedAt: '',
      expiresAt: '',
    };
    (isDraftClaimantResponseDatabaseEnabled as jest.Mock).mockResolvedValue(true);
    (getDraftResponseForCaseFromDb as jest.Mock).mockResolvedValue({rawResponse: raw});
    (updateDraftResponseInDb as jest.Mock).mockResolvedValue({rawResponse: raw});
    const req = {
      params: {id: '1645882162449409'},
      session: {user: {id: 'user-1'}},
    } as unknown as AppRequest;

    await saveClaimantResponse('1645882162449409user-1', YesNo.NO, 'option', 'intentionToProceed', req);

    expect(updateDraftResponseInDb).toHaveBeenCalled();
    expect(saveDraftClaim).not.toHaveBeenCalled();
  });
});
