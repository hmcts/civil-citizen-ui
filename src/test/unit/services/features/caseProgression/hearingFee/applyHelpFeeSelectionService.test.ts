import {getRedirectUrl} from 'services/features/caseProgression/hearingFee/applyHelpFeeSelectionService';
import {GenericYesNo} from 'form/models/genericYesNo';
import {YesNo} from 'form/models/yesNo';
import {AppRequest} from 'models/AppRequest';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {
  APPLY_HELP_WITH_FEES, HEARING_FEE_APPLY_HELP_FEE_SELECTION,
  HEARING_FEE_PAYMENT_CONFIRMATION_URL,
} from 'routes/urls';
import {getFeePaymentRedirectInformation, getFeePaymentStatus} from 'services/features/feePayment/feePaymentService';
import {generateRedisKey, getCaseDataFromStore, updateJourneyClaim} from 'modules/draft-store/draftStoreService';
import {PaymentInformation} from 'models/feePayment/paymentInformation';
import {Claim} from 'models/claim';
import {getDashboardClaimById} from 'modules/utilityService';
import {FeeType} from 'form/models/helpWithFees/feeType';

jest.mock('services/features/feePayment/feePaymentService');
jest.mock('modules/draft-store/draftStoreService');
jest.mock('modules/draft-store/paymentSessionStoreService');

jest.mock('modules/utilityService', () => ({
  getDashboardClaimById: jest.fn(),
  getRedisStoreForSession: jest.fn(),
}));

describe('getRedirectUrl', () => {
  const claimId = '1';
  const mockAppRequest = {
    session: {user: {id: 'userId'}},
    params: {id: claimId},
  } as unknown as AppRequest;
  let cached: Partial<Claim>;
  const answer = {textArea: 'Please review my order'};

  beforeEach(() => {
    jest.resetAllMocks();
    cached = {caseProgression: {requestForReviewClaimant: answer}};
    jest.mocked(updateJourneyClaim).mockImplementation(async (_key, update) => {
      const updated = update(cached);
      if (updated) cached = updated;
      return updated;
    });
  });

  it('returns gov pay url if user selects No and payment status is Initiated', async () => {
    const mockPaymentInfo = {nextUrl: 'https://payment.url', paymentReference: 'paymentRef'} as PaymentInformation;
    const mockPaymentStatus = {status: 'Initiated'};
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (getFeePaymentRedirectInformation as jest.Mock).mockResolvedValue(mockPaymentInfo);
    (getFeePaymentStatus as jest.Mock).mockResolvedValue(mockPaymentStatus);

    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);

    expect(result).toBe(mockPaymentInfo.nextUrl);
  });

  it('returns Apply help with fees start url if user selects Yes', async () => {
    const selection = new GenericYesNo(YesNo.YES);
    const result = await getRedirectUrl(claimId, selection, mockAppRequest);

    expect(result).toBe(constructResponseUrlWithIdParams(claimId, APPLY_HELP_WITH_FEES));
    expect(cached).toMatchObject({caseProgression: {hearingFeeHelpSelection: selection, requestForReviewClaimant: answer},
      feeTypeHelpRequested: FeeType.HEARING});
  });

  it('returns hearing fee confirmation url if payment status is Success', async () => {
    const mockPaymentInfo = {nextUrl: 'https://payment.url', paymentReference: 'paymentRef'} as PaymentInformation;
    const mockPaymentStatus = {status: 'Success'};
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    const hearing = {paymentInformation: mockPaymentInfo, helpWithFeesRequested: 'Yes'};
    cached.caseProgression.hearing = hearing;
    (getCaseDataFromStore as jest.Mock).mockResolvedValue(cached);
    (getFeePaymentStatus as jest.Mock).mockResolvedValue(mockPaymentStatus);

    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);

    expect(result).toBe(constructResponseUrlWithIdParams(claimId, HEARING_FEE_PAYMENT_CONFIRMATION_URL));
    expect(getFeePaymentRedirectInformation).not.toHaveBeenCalled();
    expect(cached.caseProgression).toMatchObject({hearing, requestForReviewClaimant: answer});
  });

  it('returns new payment url if previous payment failed', async () => {
    const mockPaymentInfo = {nextUrl: 'https://payment.url', paymentReference: 'paymentRef'} as PaymentInformation;
    const mockFailedPaymentStatus = {status: 'Failed'};
    const mockNewPaymentInfo = {nextUrl: 'https://new.payment.url', paymentReference: 'newPaymentRef'} as PaymentInformation;
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (getFeePaymentRedirectInformation as jest.Mock).mockResolvedValueOnce(mockPaymentInfo).mockResolvedValueOnce(mockNewPaymentInfo);
    (getFeePaymentStatus as jest.Mock).mockResolvedValue(mockFailedPaymentStatus);

    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);

    expect(result).toBe(mockNewPaymentInfo.nextUrl);
  });

  it('throws error if getFeePaymentStatus fails', async () => {
    const mockPaymentInfo = {nextUrl: 'https://payment.url', paymentReference: 'paymentRef'} as PaymentInformation;
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (getFeePaymentRedirectInformation as jest.Mock).mockResolvedValue(mockPaymentInfo);
    (getFeePaymentStatus as jest.Mock).mockRejectedValue(new Error('Failed to get payment status'));

    await expect(getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest)).rejects.toThrow('Failed to get payment status');
  });

  it('throws error if getCaseDataFromStore fails', async () => {
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockRejectedValue(new Error('Failed to get case data'));

    await expect(getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest)).rejects.toThrow('Failed to get case data');
  });

  it('propagates a failed draft update', async () => {
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (updateJourneyClaim as jest.Mock).mockRejectedValueOnce(new Error('Failed to update draft'));

    await expect(getRedirectUrl(claimId, new GenericYesNo(YesNo.YES), mockAppRequest)).rejects.toThrow('Failed to update draft');
  });

  it('saves the gateway URL and skips the status lookup for a new payment without a reference', async () => {
    const mockPaymentInfo = {nextUrl: 'https://payment.url'};
    cached = {totalClaimAmount: 125};
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (getFeePaymentRedirectInformation as jest.Mock).mockResolvedValue(mockPaymentInfo);

    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);

    expect(result).toBe(mockPaymentInfo.nextUrl);
    expect(getFeePaymentStatus).not.toHaveBeenCalled();
    expect(cached).toMatchObject({totalClaimAmount: 125, caseProgression: {hearing: {paymentInformation: mockPaymentInfo}}});
  });

  it.each(['current', 'expired', 'recreated'])('marks a %s draft when the payment service fails', async state => {
    jest.mocked(getCaseDataFromStore).mockResolvedValue(new Claim());
    jest.mocked(getFeePaymentRedirectInformation).mockRejectedValue(new Error('Payment service unavailable'));
    if (state !== 'current') cached = undefined;
    const live = Object.assign(new Claim(), {totalClaimAmount: 125});
    jest.mocked(getDashboardClaimById).mockImplementationOnce(async () => {
      if (state === 'recreated') cached = {caseProgression: {requestForReviewClaimant: answer}};
      return live;
    });
    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);
    expect(result).toBe(constructResponseUrlWithIdParams(claimId, HEARING_FEE_APPLY_HELP_FEE_SELECTION));
    expect(cached.paymentSyncError).toBe(true);
    expect(getDashboardClaimById).toHaveBeenCalledTimes(state === 'current' ? 0 : 1);
    if (state === 'expired') expect(cached.totalClaimAmount).toBe(125);
    else expect(cached.caseProgression.requestForReviewClaimant).toEqual(answer);
  });

  it('reports an expired draft when saving a fee selection', async () => {
    cached = undefined;
    await expect(getRedirectUrl(claimId, new GenericYesNo(YesNo.YES), mockAppRequest)).rejects.toThrow('Case not found');
  });

  it('returns HEARING_FEE_APPLY_HELP_FEE_SELECTION url if paymentRedirectInformation is undefined', async () => {
    (generateRedisKey as jest.Mock).mockReturnValue('redisKey');
    (getCaseDataFromStore as jest.Mock).mockResolvedValue({});
    (getFeePaymentRedirectInformation as jest.Mock).mockResolvedValue(undefined);

    const result = await getRedirectUrl(claimId, new GenericYesNo(YesNo.NO), mockAppRequest);

    expect(result).toBe(constructResponseUrlWithIdParams(claimId, HEARING_FEE_APPLY_HELP_FEE_SELECTION));
  });
});
