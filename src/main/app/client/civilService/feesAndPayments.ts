import type {AppRequest} from 'common/models/AppRequest';
import type {CivilServiceClaimFeeData, ClaimFeeData} from 'common/models/civilClaimResponse';
import {
  CIVIL_SERVICE_CLAIM_AMOUNT_URL,
  CIVIL_SERVICE_FEES_PAYMENT_STATUS_URL,
  CIVIL_SERVICE_FEES_PAYMENT_URL,
  CIVIL_SERVICE_FEES_RANGES,
  CIVIL_SERVICE_HEARING_URL,
  CIVIL_SERVICE_GENERAL_APPLICATION_FEE_URL,
} from '../civilServiceUrls';
import {FeeRange, FeeRanges} from 'common/models/feeRange';
import {plainToInstance} from 'class-transformer';
import {convertToPoundsFilter} from 'common/utils/currencyFormat';
import {PaymentInformation} from 'models/feePayment/paymentInformation';
import type {HearingFee} from 'models/caseProgression/hearingFee/hearingFee';
import type {GAFeeRequestBody} from 'services/features/generalApplication/feeDetailsService';
import {roundOffTwoDecimals} from 'common/utils/dateUtils';
import {normalizeRouteParam, requirePathSegment, RouteParam} from 'common/utils/routeParamUtils';
import {CivilServiceTransport, authenticatedGet, authenticatedPost, logger} from './transport';

export async function getFeeRanges(transport: CivilServiceTransport, req: AppRequest): Promise<FeeRanges> {
  const response = await authenticatedGet(
    transport,
    CIVIL_SERVICE_FEES_RANGES,
    req,
    `Error when getting fee ranges, req.params.id - ${req.params.id}`,
  );
  return new FeeRanges(plainToInstance(FeeRange, response.data as object[]));
}

export async function getHearingAmount(
  transport: CivilServiceTransport,
  amount: number,
  req: AppRequest,
): Promise<HearingFee> {
  const response = await authenticatedGet<HearingFee>(
    transport,
    `${CIVIL_SERVICE_HEARING_URL}/${amount}`,
    req,
    `Error when getting hearing amount, req.params.id - ${req.params.id}`,
  );
  return response.data;
}

export async function getClaimAmountFee(
  transport: CivilServiceTransport<'getClaimFeeData'>,
  amount: number,
  req: AppRequest,
): Promise<number> {
  const claimFeeData = await transport.getClaimFeeData(amount, req);
  return convertToPoundsFilter(claimFeeData?.calculatedAmountInPence.toString());
}

export async function getClaimFeeData(
  transport: CivilServiceTransport,
  amount: number,
  req: AppRequest,
): Promise<ClaimFeeData> {
  amount = roundOffTwoDecimals(amount);
  const response = await authenticatedGet<CivilServiceClaimFeeData>(
    transport,
    `${CIVIL_SERVICE_CLAIM_AMOUNT_URL}/${amount}`,
    req,
    `Error when getting claim fee data, req.params.id - ${req.params.id}`,
  );
  logger.info('Claim fee calculated');
  return {
    ...response.data,
    calculatedAmountInPence: response.data.calculatedAmountInPence === undefined
      ? undefined
      : Number(response.data.calculatedAmountInPence),
  };
}

export async function getGeneralApplicationFee(
  transport: CivilServiceTransport,
  feeRequestBody: GAFeeRequestBody,
  req: AppRequest,
): Promise<ClaimFeeData> {
  const response = await authenticatedPost<ClaimFeeData>(
    transport,
    CIVIL_SERVICE_GENERAL_APPLICATION_FEE_URL,
    feeRequestBody,
    req,
    `Error when getting general application fee data - req.params.id - ${req.params.id}`,
  );
  return response.data;
}

export async function getFeePaymentRedirectInformation(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  feeType: string,
  req: AppRequest,
): Promise<PaymentInformation> {
  const response = await authenticatedPost(
    transport,
    CIVIL_SERVICE_FEES_PAYMENT_URL.replace(':feeType', feeType).replace(':claimId', normalizeRouteParam(claimId)),
    '',
    req,
    'Error when getting fee payment redirect information',
  );
  return plainToInstance(PaymentInformation, response.data);
}

export async function getFeePaymentStatus(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  paymentReference: string,
  feeType: string,
  req: AppRequest,
): Promise<PaymentInformation> {
  const usableClaimId = requirePathSegment(claimId, 'claimId');
  const usableFeeType = requirePathSegment(feeType, 'feeType');
  const usablePaymentReference = requirePathSegment(paymentReference, 'paymentReference');
  const response = await authenticatedGet(
    transport,
    CIVIL_SERVICE_FEES_PAYMENT_STATUS_URL
      .replace(':claimId', usableClaimId)
      .replace(':feeType', usableFeeType)
      .replace(':paymentReference', usablePaymentReference),
    req,
    'Error when getting fee payment status',
  );

  return plainToInstance(PaymentInformation, response.data);
}
