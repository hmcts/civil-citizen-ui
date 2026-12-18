import Redis from 'ioredis';
import {app} from '../../../../main/app-instance';
import {AppRequest} from 'models/AppRequest';
import {Claim} from 'models/claim';
import {updateFieldDraftClaimFromStore, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {getTTLDaysForCategory, TTLCategory} from 'modules/draft-store/ttlConfig';
import {getClaimById} from 'modules/utilityService';

jest.mock('modules/utilityService', () => ({getClaimById: jest.fn()}));

describe('updating the case and user journey draft', () => {
  const id = '1645882162449409';
  const key = id + 'user-id';
  const req = {params: {id}, session: {user: {id: 'user-id'}}} as unknown as AppRequest;
  const journeyTtl = getTTLDaysForCategory(TTLCategory.JOURNEY_CACHE) * 86400;
  let redis: Redis;

  beforeEach(async () => {
    redis = new Redis();
    app.locals.draftStoreClient = redis;
    await redis.del(key);
  });
  afterEach(() => redis.disconnect());

  it('creates an expiring draft from the live claim, then skips an unchanged field', async () => {
    jest.mocked(getClaimById).mockResolvedValue(Object.assign(new Claim(), {totalClaimAmount: 125}));
    await updateFieldDraftClaimFromStore(id, req, 'respondentSolicitor1EmailAddress', 'solicitor@example.com');
    expect(JSON.parse(await redis.get(key))).toMatchObject({id: key, case_data: {totalClaimAmount: 125, respondentSolicitor1EmailAddress: 'solicitor@example.com'}});
    expect(await redis.ttl(key)).toBeCloseTo(journeyTtl, -1);
    const write = jest.spyOn(redis, 'eval');
    await updateFieldDraftClaimFromStore(id, req, 'respondentSolicitor1EmailAddress', 'solicitor@example.com');
    expect(write).not.toHaveBeenCalled();
  });

  it('reapplies a field change to the latest answer if another tab saves between read and write', async () => {
    const before = {id, case_data: {respondentSolicitor1EmailAddress: 'old@example.com'}};
    const after = {id, case_data: {...before.case_data, caseProgression: {requestForReviewClaimant: {textArea: 'New answer'}}}};
    await redis.set(key, JSON.stringify(before), 'EX', 600);
    const read = redis.get.bind(redis);
    const write = jest.spyOn(redis, 'eval');
    jest.spyOn(redis, 'get').mockImplementationOnce(async () => {
      const snapshot = await read(key);
      await redis.set(key, JSON.stringify(after), 'EX', 600);
      return snapshot;
    });
    jest.mocked(getClaimById).mockResolvedValue(new Claim());
    await updateFieldDraftClaimFromStore(id, req, 'respondentSolicitor1EmailAddress', 'new@example.com');
    expect(write).toHaveBeenCalledTimes(2);
    expect(JSON.parse(await redis.get(key))).toEqual({id, case_data: {...after.case_data, respondentSolicitor1EmailAddress: 'new@example.com'}});
  });

  it('renews the existing expiry when refreshing a journey', async () => {
    await redis.set(key, JSON.stringify({id, case_data: {totalClaimAmount: 125}}), 'EX', 60);
    await updateJourneyClaim(key, current => ({...current, paymentSyncError: true}), true);
    expect(await redis.ttl(key)).toBeCloseTo(journeyTtl, -1);
    expect(JSON.parse(await redis.get(key)).case_data).toEqual({totalClaimAmount: 125, paymentSyncError: true});
  });

  it('reports a persistent conflict without replacing the stored draft', async () => {
    const original = JSON.stringify({id, case_data: {totalClaimAmount: 125}});
    await redis.set(key, original);
    jest.spyOn(redis, 'eval').mockResolvedValue(0);
    await expect(updateJourneyClaim(key, () => ({totalClaimAmount: 250}))).rejects.toThrow('concurrent changes');
    expect(await redis.get(key)).toBe(original);
  });
});
