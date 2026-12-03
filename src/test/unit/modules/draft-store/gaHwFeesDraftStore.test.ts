jest.mock('../../../../main/app-instance', () => jest.requireActual('../../../utils/getRouteHandler'));

import {app} from '../../../../main/app-instance';
import {GaHelpWithFees} from 'models/generalApplication/gaHelpWithFees';
import {deleteDraftGAHWFDetails, getDraftGAHWFDetails, saveDraftGAHWFDetails} from 'modules/draft-store/gaHwFeesDraftStore';
import {YesNo} from 'form/models/yesNo';
import {AppRequest} from 'models/AppRequest';

const mockDraftStoreClient = {
  set: jest.fn(),
  ttl: jest.fn(),
  expireat: jest.fn(),
  get: jest.fn(),
  del: jest.fn(),
};
app.locals.draftStoreClient = mockDraftStoreClient;

const redisKey = 'test-key';
const gaHelpWithFees = new GaHelpWithFees();

const draftRequest = {params: {id: '123', appId: 'app'}, session: {user: {id: 'user'}}} as unknown as AppRequest;

describe('GA Hwf Store Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDraftStoreClient.ttl.mockResolvedValue(-1);
  });

  describe('saveDraftGAHWFDetails', () => {
    it('should save the draft Hwf details with TTL', async () => {
      mockDraftStoreClient.set.mockResolvedValueOnce(null);

      await saveDraftGAHWFDetails(draftRequest, redisKey, gaHelpWithFees);
      const stringfyData = JSON.stringify(gaHelpWithFees);
      expect(mockDraftStoreClient.set).toHaveBeenCalledWith(redisKey, stringfyData, 'EX', expect.any(Number));
      expect(mockDraftStoreClient.expireat).not.toHaveBeenCalled();
    });
  });

  describe('gaHelpWithFees', () => {
    it('should return the draft response from Redis', async () => {
      const mockGAHwF = new GaHelpWithFees();
      mockGAHwF.applyHelpWithFees = {option: YesNo.YES};
      const dataFromRedis = JSON.stringify(mockGAHwF);
      mockDraftStoreClient.get.mockResolvedValueOnce(dataFromRedis);

      const result = await getDraftGAHWFDetails(draftRequest, redisKey);

      expect(mockDraftStoreClient.get).toHaveBeenCalledWith(redisKey);
      expect(result).toEqual(mockGAHwF);
    });

    it('should delete the redis help with fees draft', async () => {
      mockDraftStoreClient.get.mockResolvedValueOnce('{"helpWithFeesRequested":"yes"}');

      await deleteDraftGAHWFDetails(draftRequest, redisKey);

      expect(mockDraftStoreClient.del).toHaveBeenCalledWith(redisKey);
    });

    it('should return an empty GaResponse object if data is not available', async () => {
      mockDraftStoreClient.get.mockResolvedValueOnce(null);

      const result = await getDraftGAHWFDetails(draftRequest, redisKey);

      expect(mockDraftStoreClient.get).toHaveBeenCalledWith(redisKey);
      expect(result).toEqual(expect.any(GaHelpWithFees));
    });
  });
});
