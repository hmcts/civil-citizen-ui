import {app} from '../../app-instance';
import {isGeneralApplicationDraftDatabaseEnabled} from 'app/auth/launchdarkly/launchDarklyClient';
import {AppRequest} from 'common/models/AppRequest';
import {GaHelpWithFees} from 'models/generalApplication/gaHelpWithFees';
import {TTLCategory} from './ttlConfig';
import {writeWithTTL} from './redisWriteHelper';
import {applicationIdFromRedisKey, clearDurableHelpWithFees, loadHelpWithFeesDraft, syncHelpWithFeesDraft} from './generalApplication/generalApplicationDraftSync';

const {Logger} = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('draftStoreService');

export const saveDraftGAHWFDetails = async (req: AppRequest, redisKey: string, response: GaHelpWithFees) => {
  try {
    const existing = await app.locals.draftStoreClient.get(redisKey);
    const databaseEnabled = await isGeneralApplicationDraftDatabaseEnabled();
    if (existing || !databaseEnabled) {
      await writeWithTTL(redisKey, response, TTLCategory.GA_JOURNEY);
      return;
    }
    try {
      await syncHelpWithFeesDraft(req, response, applicationIdFromRedisKey(redisKey, req.session?.user?.id));
    } catch (syncError) {
      logger.error('Help with fees database write failed, keeping the draft in Redis: ' + syncError);
      await writeWithTTL(redisKey, response, TTLCategory.GA_JOURNEY);
      throw syncError;
    }
  } catch (err) {
    logger.error('issue on saving respondent response' + err);
    throw err;
  }
};

export const getDraftGAHWFDetails = async (req: AppRequest, redisKey: string): Promise<GaHelpWithFees> => {
  const dataFromRedis = await app.locals.draftStoreClient.get(redisKey);
  if (dataFromRedis) {
    return convertRedisDataToGaRespondentResponse(dataFromRedis);
  }
  const durableHelpWithFees = await loadHelpWithFeesDraft(req, applicationIdFromRedisKey(redisKey, req.session?.user?.id));
  if (durableHelpWithFees) {
    return durableHelpWithFees;
  }
  return convertRedisDataToGaRespondentResponse(dataFromRedis);
};

const convertRedisDataToGaRespondentResponse = (data: string) => {
  let jsonData = undefined;
  if (data) {
    try {
      jsonData = JSON.parse(data);
    } catch (err: unknown) {
      logger.error(`${(err as Error).stack || err}`);
    }
  }
  return Object.assign(new GaHelpWithFees(), jsonData);
};

export const deleteDraftGAHWFDetails = async (req: AppRequest, redisKey: string): Promise<void> => {
  const existing = await app.locals.draftStoreClient.get(redisKey);
  await app.locals.draftStoreClient.del(redisKey);
  if (!existing) {
    await clearDurableHelpWithFees(req, applicationIdFromRedisKey(redisKey, req.session?.user?.id));
  }
};
