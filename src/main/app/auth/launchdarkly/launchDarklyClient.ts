import config from 'config';
import {isUiPreviewEnabled} from 'common/utils/uiPreviewConfig';
import {init, LDFlagValue, LDUser} from '@launchdarkly/node-server-sdk';
import {TestData} from '@launchdarkly/node-server-sdk/integrations';

let ldClient: Awaited<ReturnType<ReturnType<typeof init>['waitForInitialization']>>;
let testData: InstanceType<typeof TestData>;

const CASEWORKER_EVENTS = 'cui-case-events-enabled';
const SHUTTER_CUI_SERVICE = 'shutter-cui-service';
const SHUTTER_PCQ = 'shutter-pcq';
const GA_FOR_LIPS = 'GaForLips';
const IS_DASHBOARD_ENABLED_FOR_CASE = 'is-dashboard-enabled-for-case';
const CARM_ENABLED_FOR_CASE = 'cam-enabled-for-case';
const MULTI_OR_INTERMEDIATE_TRACK = 'multi-or-intermediate-track';
const EA_COURT_FOR_GA_LIPS = 'ea-courts-whitelisted-for-ga-lips';
const QUERY_MANAGEMENT = 'cui-query-management';
const WELSH_FOR_MAIN_CLAIM = 'enableWelshForMainCase';
const IS_DEFENDANT_NOC_ONLINE_FOR_CASE = 'is-defendant-noc-online-for-case';
const CUI_GA_NRO = 'cui-ga-nro';
const JUDGMENT_BUFFER = 'judgment-buffer';
const BREATHING_SPACE = 'cui-breathing-space';
const HMCTS_ACCESS_MIGRATION = 'hmcts-access-migration';
const USER_CASE_ROLES_SESSION_CACHE = 'cui-user-case-roles-session-cache-enabled';
const DRAFT_CLAIM_DATABASE = 'cui-draft-claim-database';
const GENERAL_APPLICATION_DRAFT_DATABASE = 'general-application-draft-database';
const PART36_ENABLED = 'part36-enabled';
const EARLY_CLAIM_TERMINATION = 'early-claim-termination';

async function getClient(): Promise<void> {
  const launchDarklyTestSdk = isUiPreviewEnabled() ? 'local-preview' : process.env.LAUNCH_DARKLY_SDK || config.get<string>('services.launchDarkly.sdk');

  if (launchDarklyTestSdk) {
    let client;
    if (process.env.NODE_ENV === 'e2eTest') {
      testData = new TestData();
      await testData.update(testData.flag(SHUTTER_CUI_SERVICE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(SHUTTER_PCQ).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(GA_FOR_LIPS).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(IS_DASHBOARD_ENABLED_FOR_CASE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(CARM_ENABLED_FOR_CASE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(MULTI_OR_INTERMEDIATE_TRACK).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(GA_FOR_LIPS).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(EA_COURT_FOR_GA_LIPS).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(QUERY_MANAGEMENT).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(CUI_GA_NRO).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(JUDGMENT_BUFFER).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(HMCTS_ACCESS_MIGRATION).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(USER_CASE_ROLES_SESSION_CACHE).booleanFlag().variationForAll(true));
      await testData.update(testData.flag(BREATHING_SPACE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(DRAFT_CLAIM_DATABASE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(GENERAL_APPLICATION_DRAFT_DATABASE).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(PART36_ENABLED).booleanFlag().variationForAll(false));
      await testData.update(testData.flag(EARLY_CLAIM_TERMINATION).booleanFlag().variationForAll(false));

      if (isUiPreviewEnabled()) {
        for (const flag of [GA_FOR_LIPS, EA_COURT_FOR_GA_LIPS, IS_DASHBOARD_ENABLED_FOR_CASE, QUERY_MANAGEMENT, WELSH_FOR_MAIN_CLAIM]) {
          await testData.update(testData.flag(flag).booleanFlag().variationForAll(true));
        }
      }
      client = init(launchDarklyTestSdk, {
        updateProcessor: testData.getFactory(),
        ...(isUiPreviewEnabled() ? {sendEvents: false, diagnosticOptOut: true} : {}),
      });
    } else {
      client = init(launchDarklyTestSdk);
    }
    ldClient = await client.waitForInitialization();
  }
}

export async function updateE2EKey(key: string, variation: boolean): Promise<void>{
  await getFlagValue(key) as boolean;
  await testData.update(testData.flag(key).booleanFlag().variationForAll(variation));
}

async function getUser(epoch: string): Promise<LDUser> {
  const launchDarklyEnv = config.get<string>('services.launchDarkly.env');
  let user: LDUser = {'name': 'civil-service', 'key': 'civil-service'};

  if (launchDarklyEnv) {
    user = {
      'name': 'civil-service', 'key': 'civil-service',
      'custom': {
        environment: launchDarklyEnv,
        timestamp: epoch || new Date().getMilliseconds(),
      },
    };

  }
  return user;
}

async function getUserLocation(location: string): Promise<LDUser> {
  const launchDarklyEnv = config.get<string>('services.launchDarkly.env');
  let user: LDUser = {'name': 'civil-service', 'key': 'civil-service'};

  if (launchDarklyEnv) {
    user = {
      'name': 'civil-service', 'key': 'civil-service',
      'custom': {
        environment: launchDarklyEnv,
        location: location,
      },
    };

  }
  return user;
}

export async function getFlagValue(
  key: string, epoch?: string,
): Promise<LDFlagValue> {
  if (!ldClient) await getClient();
  if (ldClient)
    return await ldClient.variation(key, await getUser(epoch), false);
}

export async function getEaFlagValueForGaLips(
  key: string, location?: string,
): Promise<LDFlagValue> {
  if (!ldClient) await getClient();
  if (ldClient)
    return await ldClient.variation(key, await getUserLocation(location), false);
}

export async function isGaForLipsEnabledAndLocationWhiteListed(location: string): Promise<boolean> {
  const gaLipsFlag = await getFlagValue(GA_FOR_LIPS) as boolean;
  const eaFlagForGaLips =  await getEaFlagValueForGaLips(EA_COURT_FOR_GA_LIPS, location) as boolean;
  return gaLipsFlag && eaFlagForGaLips;
}

export async function isServiceShuttered(): Promise<boolean> {
  return await getFlagValue(SHUTTER_CUI_SERVICE) as boolean;
}

export async function isPcqShutterOn(): Promise<boolean> {
  return await getFlagValue(SHUTTER_PCQ) as boolean;
}

export async function isGaForLipsEnabled(): Promise<boolean> {
  return await getFlagValue(GA_FOR_LIPS) as boolean;
}

export async function isHmctsAccessMigrationEnabled(): Promise<boolean> {
  return await getFlagValue(HMCTS_ACCESS_MIGRATION) as boolean;
}

export async function isDashboardEnabledForCase(date: Date): Promise<boolean> {
  const { DateTime } = require('luxon');
  const systemTimeZone = DateTime.local().zoneName;
  const epoch = DateTime.fromISO(date, { zone: systemTimeZone }).toSeconds();
  const dashboardEnabledForR2Cases =  await getFlagValue(IS_DASHBOARD_ENABLED_FOR_CASE, epoch) as boolean;
  return dashboardEnabledForR2Cases;
}

export async function isCarmEnabledForCase(date: Date): Promise<boolean> {
  const { DateTime } = require('luxon');
  const systemTimeZone = DateTime.local().zoneName;
  const epoch = DateTime.fromISO(date, { zone: systemTimeZone }).toSeconds();
  return await getFlagValue(CARM_ENABLED_FOR_CASE, epoch) as boolean;
}

export async function isMintiEnabledForCase(date: Date): Promise<boolean> {
  const { DateTime } = require('luxon');
  const systemTimeZone = DateTime.local().zoneName;
  const epoch = DateTime.fromISO(date, { zone: systemTimeZone }).toSeconds();
  const mintiApplicable = await getFlagValue(MULTI_OR_INTERMEDIATE_TRACK, epoch) as boolean;
  return mintiApplicable;
}

export async function isCaseWorkerEventsEnabled(): Promise<boolean> {
  return await getFlagValue(CASEWORKER_EVENTS) as boolean;
}

export async function isQueryManagementEnabled(date: Date): Promise<boolean> {
  const { DateTime } = require('luxon');
  const systemTimeZone = DateTime.local().zoneName;
  const epoch = DateTime.fromISO(date, { zone: systemTimeZone }).toSeconds();
  return await getFlagValue(QUERY_MANAGEMENT, epoch) as boolean;
}

export async function isWelshEnabledForMainCase(): Promise<boolean> {
  return await getFlagValue(WELSH_FOR_MAIN_CLAIM) as boolean;
}

export async function isDefendantNoCOnlineForCase(date: Date): Promise<boolean> {
  const { DateTime } = require('luxon');
  const systemTimeZone = DateTime.local().zoneName;
  const epoch = DateTime.fromISO(date, { zone: systemTimeZone }).toSeconds();
  return await getFlagValue(IS_DEFENDANT_NOC_ONLINE_FOR_CASE, epoch) as boolean;
}

export async function isCuiGaNroEnabled(): Promise<boolean> {
  return await getFlagValue(CUI_GA_NRO);
}

export async function isJudgmentBufferEnabled(): Promise<boolean> {
  return await getFlagValue(JUDGMENT_BUFFER) as boolean;
}

export async function isBreathingSpaceEnabled(): Promise<boolean> {
  return await getFlagValue(BREATHING_SPACE) as boolean;
}

export async function isDraftClaimDatabaseEnabled(): Promise<boolean> {
  return await getFlagValue(DRAFT_CLAIM_DATABASE) as boolean;
}

export async function isGeneralApplicationDraftDatabaseEnabled(): Promise<boolean> {
  return await getFlagValue(GENERAL_APPLICATION_DRAFT_DATABASE) as boolean;
}

export async function isPart36Enabled(): Promise<boolean> {
  return await getFlagValue(PART36_ENABLED) as boolean;
}

export async function isEarlyClaimTerminationEnabled(): Promise<boolean> {
  return await getFlagValue(EARLY_CLAIM_TERMINATION) as boolean;
}

/**
 * Kill-switch for DTSCCI-5946 session-scoped /userCaseRoles cache.
 * Requires config `caches.userCaseRoles.enabled` and LD flag
 * `cui-user-case-roles-session-cache-enabled` (defaults to true when LD is unavailable).
 */
export async function isUserCaseRolesSessionCacheEnabled(): Promise<boolean> {
  try {
    const enabled = config.get<boolean | string>('caches.userCaseRoles.enabled');
    if (enabled !== true && enabled !== 'true') {
      return false;
    }
  } catch {
    return false;
  }
  if (!ldClient) await getClient();
  if (!ldClient) {
    return true;
  }
  return await ldClient.variation(USER_CASE_ROLES_SESSION_CACHE, await getUser(undefined), true) as boolean;
}
