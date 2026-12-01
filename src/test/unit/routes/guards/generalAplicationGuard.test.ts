import {isCuiGaNroEnabled, isGaForLipsEnabled, isGaForLipsEnabledAndLocationWhiteListed} from 'app/auth/launchdarkly/launchDarklyClient';
import {Claim} from 'common/models/claim';
import {Request, Response} from 'express';
import {CivilServiceClient} from 'client/civilServiceClient';
import {isGAForLiPEnabled} from 'routes/guards/generalAplicationGuard';
import {getGaApplicationEntryUrl, offlineApplicationGuidanceUrl} from 'services/commons/generalApplicationHelper';
import {getClaimById} from 'modules/utilityService';
import {APPLICATION_TYPE_URL, DEFENDANT_SUMMARY_URL} from 'routes/urls';

jest.mock('../../../../main/app/auth/launchdarkly/launchDarklyClient');
jest.mock('../../../../main/modules/draft-store/draftStoreService');
jest.mock('../../../../main/modules/utilityService', () => ({
  getRedisStoreForSession: jest.fn(),
  getClaimById: jest.fn(),
}));
jest.mock('../../../../main/services/features/generalApplication/response/generalApplicationResponseStoreService', () => ({
  saveDraftGARespondentResponse: jest.fn(),
  getDraftGARespondentResponse: jest.fn(),
}));
jest.mock('../../../../main/modules/draft-store/gaHwFeesDraftStore', () => ({
  saveDraftGAHWFDetails: jest.fn(),
  getDraftGAHWFDetails: jest.fn(),
}));

describe('GAFlagGuard', () => {
  let req: Partial<Request>;
  let res: Partial<Response> & { redirect: jest.Mock };
  let next: jest.Mock;

  beforeEach(() => {
    req = {params: {id: '123'}, originalUrl: '/case/123/general-application/application-type'};
    res = {redirect: jest.fn()};
    next = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('should call next when GaForLips is enabled', async () => {
    (isGaForLipsEnabled as jest.Mock).mockResolvedValueOnce(true);
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce({generalApplications: []} as unknown as Claim);

    await isGAForLiPEnabled(req as Request, res as Response, next);

    expect(CivilServiceClient.prototype.retrieveClaimDetails).not.toHaveBeenCalled();
    expect(getClaimById).toHaveBeenCalledWith('123', req, true);
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('should redirect when GaForLips is disabled and there is no existing general application', async () => {
    (isGaForLipsEnabled as jest.Mock).mockResolvedValueOnce(false);
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce({generalApplications: []} as unknown as Claim);

    await isGAForLiPEnabled(req as Request, res as Response, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(offlineApplicationGuidanceUrl.replace(':id', '123'));
  });

  it('should call next when GaForLips is disabled but an existing general application is accessible', async () => {
    jest.mocked(isGaForLipsEnabled).mockResolvedValue(false);
    jest.mocked(isGaForLipsEnabledAndLocationWhiteListed).mockResolvedValue(false);
    jest.mocked(isCuiGaNroEnabled).mockResolvedValue(true);
    jest.mocked(getClaimById).mockResolvedValue(new Claim());
    const latest = Object.assign(new Claim(), {defendantUserDetails: 'assigned', generalApplications: [{id: 'test'}]});
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValueOnce(latest);
    expect(await getGaApplicationEntryUrl(latest)).toBe(APPLICATION_TYPE_URL);
    await isGAForLiPEnabled(req as Request, res as Response, next);
    expect(getClaimById).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('returns other unavailable application routes directly to the case overview', async () => {
    req.originalUrl = '/case/123/general-application/summary';
    jest.mocked(isGaForLipsEnabled).mockResolvedValue(false);
    jest.spyOn(CivilServiceClient.prototype, 'retrieveClaimDetails').mockResolvedValue(new Claim());
    await isGAForLiPEnabled(req as Request, res as Response, next);
    expect(res.redirect).toHaveBeenCalledWith(DEFENDANT_SUMMARY_URL.replace(':id', '123'));
    expect(next).not.toHaveBeenCalled();
  });
});
