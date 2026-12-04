import config from 'config';
import axios from 'axios';
import { app } from '../../app-instance';
import { Address, AddressInfoResponse, AddressOptions, Point } from 'models/ordnanceSurveyKey/ordnanceSurveyKey';

const { Logger } = require('@hmcts/nodejs-logging');
const logger = Logger.getLogger('ordnanceSurveyKeyService');

const CACHE_KEY_PREFIX = 'postcode:';
const EMPTY_RESULT_TTL_SECONDS = 300;

type PostcodeCacheClient = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', ttlSeconds: number): Promise<unknown>;
};

const normalisePostcode = (postcode: string): string => postcode.replace(/\s/g, '').toUpperCase();

const getCacheTtlSeconds = (): number => {
  try {
    const value = Number(config.get('services.postcodeLookup.cacheTtlSeconds'));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
};

const getCacheClient = (): PostcodeCacheClient | undefined => app.locals.draftStoreClient;

const reviveCachedResponse = (raw: string): AddressInfoResponse | undefined => {
  const parsed = JSON.parse(raw) as { addresses?: AddressOptions[]; valid?: boolean };
  if (!Array.isArray(parsed?.addresses) || typeof parsed.valid !== 'boolean') {
    return undefined;
  }

  const addresses = parsed.addresses.map(address => new Address({
    ...address,
    point: new Point(address.point?.type ?? 'Point', address.point?.coordinates ?? []),
  }));
  return new AddressInfoResponse(addresses, parsed.valid);
};

const readCachedPostcode = async (key: string): Promise<AddressInfoResponse | undefined> => {
  const client = getCacheClient();
  if (!client) {
    return undefined;
  }

  try {
    const cached = await client.get(key);
    if (!cached) {
      return undefined;
    }
    return reviveCachedResponse(cached);
  } catch (error) {
    logger.warn('Postcode lookup cache read failed', error);
    return undefined;
  }
};

const writeCachedPostcode = async (key: string, response: AddressInfoResponse, ttlSeconds: number): Promise<void> => {
  const client = getCacheClient();
  if (!client || ttlSeconds <= 0) {
    return;
  }

  try {
    await client.set(key, JSON.stringify(response), 'EX', ttlSeconds);
  } catch (error) {
    logger.warn('Postcode lookup cache write failed', error);
  }
};

type OsError = {
  message?: string;
  response?: {
    status?: number;
    data?: {
      fault?: {
        faultstring?: string;
        detail?: { errorcode?: string };
      };
    };
  };
};

export const getOsErrorStatus = (error: unknown): number | undefined => {
  return (error as OsError)?.response?.status;
};

export const isOsAuthError = (error: unknown): boolean => {
  const osError = error as OsError;
  const status = getOsErrorStatus(error);
  return status === 401 || status === 403 || osError?.response?.data?.fault?.detail?.errorcode === 'oauth.v2.InvalidApiKey';
};

interface OSAddress {
  UPRN: string;
  UDPRN?: string;
  ADDRESS: string;
  BUILDING_NUMBER?: string | number;
  BUILDING_NAME?: string;
  SUB_BUILDING_NAME?: string;
  THOROUGHFARE_NAME?: string;
  POST_TOWN?: string;
  POSTCODE?: string;
  POSTAL_ADDRESS_CODE?: string;
  LOGICAL_STATUS_CODE?: string;
  BLPU_STATE_CODE?: string;
  COUNTRY_CODE?: string;
  ORGANISATION_NAME?: string;
  ORGANISATION?: string;
  DEPARTMENT_NAME?: string;
  PO_BOX_NUMBER?: string;
  DEPENDENT_THOROUGHFARE_NAME?: string;
  DEPENDENT_LOCALITY?: string;
  DOUBLE_DEPENDENT_LOCALITY?: string;
  TOWN_NAME?: string;
  POSTCODE_LOCATOR?: string;
  X_COORDINATE: number;
  Y_COORDINATE: number;
  PAO_START_NUMBER?: string | number;
  PAO_START_SUFFIX?: string;
  PAO_END_NUMBER?: string | number;
  PAO_END_SUFFIX?: string;
  PAO_TEXT?: string;
  SAO_TEXT?: string;
  SAO_START_NUMBER?: string | number;
  SAO_START_SUFFIX?: string;
  SAO_END_NUMBER?: string | number;
  SAO_END_SUFFIX?: string;
  STREET_DESCRIPTION?: string;
  USRN?: string;
}

interface OSResult {
  DPA?: OSAddress;
  LPI?: OSAddress;
}

const isNonPostalHistoricalOrNoLongerExisting = (source: OSAddress): boolean => {
  return !source ||
    source.POSTAL_ADDRESS_CODE === 'N' ||
    source.LOGICAL_STATUS_CODE === '8' ||
    source.BLPU_STATE_CODE === '4';
};

const getCountry = (countryCode?: string): string | null => {
  switch (countryCode?.toUpperCase()) {
    case 'E': return 'England';
    case 'W': return 'Wales';
    default: return null;
  }
};

const formatBuildingNumber = (source: OSAddress): string | undefined => {
  return (source.BUILDING_NUMBER?.toString() ?? [
    source.PAO_START_NUMBER?.toString(),
    source.PAO_START_SUFFIX?.toString(),
    source.PAO_END_NUMBER ? `-${source.PAO_END_NUMBER}` : '',
    source.PAO_END_SUFFIX?.toString(),
  ].filter(Boolean).join('')) || undefined;
};

const formatSubBuildingName = (source: OSAddress): string | undefined => {
  return (source.SUB_BUILDING_NAME ?? [
    source.SAO_TEXT?.toString(),
    source.SAO_START_NUMBER?.toString(),
    source.SAO_START_SUFFIX?.toString(),
    source.SAO_END_NUMBER ? `-${source.SAO_END_NUMBER}` : '',
    source.SAO_END_SUFFIX?.toString(),
  ].filter(Boolean).join(' ')) || undefined;
};

const mapToAddress = (source: OSAddress): Address | null => {
  if (isNonPostalHistoricalOrNoLongerExisting(source)) return null;

  const country = getCountry(source.COUNTRY_CODE);
  if (!country) return null;

  return new Address({
    uprn: source.UPRN,
    organisationName: source.ORGANISATION_NAME ?? source.ORGANISATION,
    departmentName: source.DEPARTMENT_NAME,
    poBoxNumber: source.PO_BOX_NUMBER,
    buildingName: source.BUILDING_NAME ?? source.PAO_TEXT,
    subBuildingName: formatSubBuildingName(source),
    buildingNumber: formatBuildingNumber(source),
    thoroughfareName: source.THOROUGHFARE_NAME ?? source.STREET_DESCRIPTION,
    dependentThoroughfareName: source.DEPENDENT_THOROUGHFARE_NAME,
    dependentLocality: source.DEPENDENT_LOCALITY,
    doubleDependentLocality: source.DOUBLE_DEPENDENT_LOCALITY,
    postTown: source.POST_TOWN ?? source.TOWN_NAME ?? '',
    postcode: source.POSTCODE ?? source.POSTCODE_LOCATOR ?? '',
    postcodeType: source.POSTAL_ADDRESS_CODE ?? '',
    formattedAddress: source.ADDRESS,
    point: new Point('Point', [source.X_COORDINATE, source.Y_COORDINATE]),
    udprn: source.UDPRN ?? source.UPRN,
    country,
  });
};

const prioritizeDpa = (a: OSResult, b: OSResult): number => {
  if (a.DPA && !b.DPA) return -1;
  if (!a.DPA && b.DPA) return 1;
  return 0;
};

const deduplicateByFormattedAddress = (addresses: Address[]): Address[] => {
  const seen = new Set<string>();
  return addresses.filter((addr) => {
    if (seen.has(addr.formattedAddress)) {
      return false;
    }
    seen.add(addr.formattedAddress);
    return true;
  });
};

export async function lookupByPostcodeAndDataSet(postCode: string): Promise<AddressInfoResponse> {
  const ttlSeconds = getCacheTtlSeconds();
  const normalisedPostcode = normalisePostcode(postCode);
  const cacheKey = ttlSeconds > 0 && normalisedPostcode ? `${CACHE_KEY_PREFIX}${normalisedPostcode}` : undefined;

  if (cacheKey) {
    const cached = await readCachedPostcode(cacheKey);
    if (cached) {
      logger.info(`Postcode lookup retrieved from cache for ${cacheKey}`);
      return cached;
    }
  }

  const apiKey = config.get<string>('services.postcodeLookup.ordnanceSurveyApiKey');
  const url = config.get<string>('services.postcodeLookup.ordnanceSurveyApiUrl');

  if (!apiKey) {
    logger.error('Ordnance Survey API key is missing or not configured');
    throw new Error('Ordnance Survey API key is not configured');
  }

  let response;
  try {
    response = await axios.get(`${url}/search/places/v1/postcode`, {
      params: {
        dataset: 'DPA,LPI',
        postcode: postCode,
      },
      headers: {
        key: apiKey,
      },
    });
  } catch (error: unknown) {
    const osError = error as OsError;
    const status = getOsErrorStatus(error);
    const fault = osError?.response?.data?.fault;
    const faultMessage = fault?.faultstring || fault?.detail?.errorcode || osError?.message || 'Unknown error';

    if (isOsAuthError(error)) {
      logger.error(`Ordnance Survey API authentication failed (${status ?? 'unknown'}): ${faultMessage}`);
    } else if (status && status >= 400 && status < 500) {
      logger.warn(`Ordnance Survey API request rejected with status ${status}: ${faultMessage}`);
    } else {
      logger.error(`Ordnance Survey API request failed${status ? ` with status ${status}` : ''}: ${faultMessage}`);
    }
    throw error;
  }

  const results: OSResult[] = response?.data?.results ?? [];

  // Map results to Address objects, prioritizing DPA over LPI and deduplicating by UPRN
  const processedUprns = new Set<string>();
  const addresses = [...results]
    .sort(prioritizeDpa)
    .map((jsonAddress: OSResult) => {
      const source = jsonAddress.DPA ?? jsonAddress.LPI;
      if (!source || processedUprns.has(source.UPRN)) return null;

      const address = mapToAddress(source);
      if (address) {
        processedUprns.add(source.UPRN);
      }
      return address;
    })
    .filter((addr): addr is Address => addr !== null);

  const mapped = new AddressInfoResponse(deduplicateByFormattedAddress(addresses), true);
  if (cacheKey) {
    const cacheTtl = mapped.addresses.length > 0 ? ttlSeconds : Math.min(ttlSeconds, EMPTY_RESULT_TTL_SECONDS);
    await writeCachedPostcode(cacheKey, mapped, cacheTtl);
  }
  return mapped;
}
