process.env.NODE_ENV = 'test';
import './sharedMocks';
import {Claim} from '../../main/common/models/claim';
import {draftStoreServiceMock} from './sharedMocks';

beforeEach(() => {
  jest.clearAllMocks();
  draftStoreServiceMock.getCaseDataFromStore.mockResolvedValue(new Claim());
  draftStoreServiceMock.getDraftClaimFromStore.mockResolvedValue({id: 'test-draft'});
  draftStoreServiceMock.saveDraftClaim.mockResolvedValue(undefined);
  draftStoreServiceMock.createDraftClaimInStoreWithExpiryTime.mockResolvedValue(undefined);
  draftStoreServiceMock.deleteDraftClaimFromStore.mockResolvedValue(undefined);
  draftStoreServiceMock.updateFieldDraftClaimFromStore.mockResolvedValue(undefined);
  draftStoreServiceMock.updateJourneyClaim.mockImplementation(async (key: string, update: (claim: Claim) => Claim | undefined) => {
    const updated = update(await draftStoreServiceMock.getCaseDataFromStore(key, true));
    if (updated) await draftStoreServiceMock.saveDraftClaim(key, updated);
    return updated;
  });
  draftStoreServiceMock.generateRedisKey.mockReturnValue('test-redis-key');
});

