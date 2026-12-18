import request from 'supertest';
const Redis: typeof import('ioredis').default = require('ioredis-mock');
process.env.NODE_ENV = 'test';
import '../../setup/testSetup';
import {app} from '../../../main/app';
import {
  APPLY_HELP_WITH_FEES,
  APPLY_HELP_WITH_FEES_REFERENCE,
  APPLY_HELP_WITH_FEES_START,
  DASHBOARD_CLAIMANT_URL,
  DASHBOARD_NOTIFICATION_REDIRECT,
  DEFENDANT_SUMMARY_URL,
  HEARING_FEE_APPLY_HELP_FEE_SELECTION,
  HEARING_FEE_CANCEL_JOURNEY,
  HEARING_FEE_CONFIRMATION_URL,
  HEARING_FEE_MAKE_PAYMENT_AGAIN_URL,
  HEARING_FEE_PAYMENT_CONFIRMATION_URL,
  PAY_HEARING_FEE_SUCCESSFUL_URL,
  PAY_HEARING_FEE_UNSUCCESSFUL_URL,
  PAY_HEARING_FEE_URL,
  REQUEST_FOR_RECONSIDERATION_URL,
} from '../../../main/routes/urls';
import {civilServiceClientMock, paymentServiceMock} from '../../setup/sharedMocks';
import {createClaimWithBasicApplicantDetails} from '../../../test/utils/mockClaimForCheckAnswers';
import {CaseState} from '../../../main/common/form/models/claimDetails';
import {CaseRole} from '../../../main/common/form/models/caseRoles';
import {FeeType} from '../../../main/common/form/models/helpWithFees/feeType';
import {YesNo} from '../../../main/common/form/models/yesNo';
import {Claim} from '../../../main/common/models/claim';
import {CaseProgressionHearing} from '../../../main/common/models/caseProgression/caseProgressionHearing';
import {HearingFee, HearingFeeInformation} from '../../../main/common/models/caseProgression/hearingFee/hearingFee';
import {constructResponseUrlWithIdParams} from '../../../main/common/utils/urlFormatter';

const CLAIM_ID = '1640995200000000';
const SESSION_USER_ID = 'integration-user';
const PAYMENT_REFERENCE = 'RC-1640-9952-0000-0001';
const GATEWAY_NEXT_URL = 'https://card.payments.service.gov.uk/secure/next';
const NEW_GATEWAY_NEXT_URL = 'https://card.payments.service.gov.uk/secure/retry';

const route = (url: string, claimId = CLAIM_ID): string => url.replace(':id', claimId);

/**
 * Injects a session user immediately after express-session so the real payment
 * services (which read req.session.user.id) can run end-to-end in the harness.
 */
const injectSessionUser = (): void => {
  const expressApp = app as unknown as {
    router?: {stack: Array<{name?: string; handle?: {name?: string}}>};
    _router?: {stack: Array<{name?: string; handle?: {name?: string}}>};
  };
  const router = expressApp.router ?? expressApp._router;
  const stack = router.stack;
  if (stack.some((layer) => layer.handle?.name === 'sessionUserInjector')) {
    return;
  }
  const sessionLayerIndex = stack.findIndex((layer) => (layer.handle?.name ?? layer.name) === 'session');
  const sessionUserInjector = (req: {session?: {user?: unknown}}, _res: unknown, next: () => void): void => {
    if (req.session) {
      req.session.user = {
        accessToken: 'token',
        idToken: 'token',
        email: '',
        familyName: '',
        givenName: '',
        roles: [],
        id: SESSION_USER_ID,
      };
    }
    next();
  };
  app.use(sessionUserInjector as never);
  const injectorLayer = stack.pop();
  stack.splice(sessionLayerIndex + 1, 0, injectorLayer);
};

const setDraftClaim = (claim: Claim) =>
  app.locals.draftStoreClient.set(CLAIM_ID + SESSION_USER_ID, JSON.stringify({id: claim.id, case_data: claim}));

const buildStartScreenClaim = (caseRole: CaseRole): Claim => {
  const claim = createClaimWithBasicApplicantDetails();
  claim.id = CLAIM_ID;
  claim.legacyCaseReference = CLAIM_ID;
  claim.caseRole = caseRole;
  claim.totalClaimAmount = 1500;
  claim.caseProgressionHearing = new CaseProgressionHearing(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    new HearingFeeInformation(
      Object.assign(new HearingFee(), {calculatedAmountInPence: '12300', code: 'FEE0441', version: '1'}),
      new Date('2025-04-12T00:00:00.000Z'),
    ),
  );
  return claim;
};

const buildClaimWithPaymentInfo = (overrides: Partial<{paymentReference: string; nextUrl: string}> = {}): Claim => {
  const claim = createClaimWithBasicApplicantDetails();
  claim.id = CLAIM_ID;
  claim.legacyCaseReference = CLAIM_ID;
  claim.caseRole = CaseRole.CLAIMANT;
  claim.totalClaimAmount = 1500;
  claim.caseProgression = {
    hearing: {
      paymentInformation: {
        paymentReference: overrides.paymentReference ?? PAYMENT_REFERENCE,
        nextUrl: overrides.nextUrl ?? GATEWAY_NEXT_URL,
      },
    },
  } as never;
  return claim;
};

const buildClaimWithoutPaymentInfo = (): Claim => {
  const claim = createClaimWithBasicApplicantDetails();
  claim.id = CLAIM_ID;
  claim.legacyCaseReference = CLAIM_ID;
  claim.caseRole = CaseRole.CLAIMANT;
  claim.totalClaimAmount = 1500;
  claim.caseProgression = {hearing: {}} as never;
  return claim;
};

const buildHwfSelectionClaim = (): Claim => {
  const claim = buildClaimWithoutPaymentInfo();
  claim.caseProgression = {hearing: {}} as never;
  claim.caseProgressionHearing = {
    hearingFeeInformation: {hearingFee: {calculatedAmountInPence: '12300', code: 'FEE0441', version: '1'}},
  } as never;
  return claim;
};

beforeAll(() => {
  injectSessionUser();
});

describe('Integration: hearing fee payment journey', () => {
  beforeEach(async () => {
    app.locals.draftStoreClient = new Redis();
    await app.locals.draftStoreClient.flushdb();
    jest.spyOn(app.locals.draftStoreClient, 'del');
    paymentServiceMock.getFeePaymentStatus.mockReset();
    paymentServiceMock.getFeePaymentRedirectInformation.mockReset();
  });

  afterEach(() => {
    app.locals.draftStoreClient.disconnect();
  });

  describe('pay hearing fee start screen', () => {
    it('renders the start screen with the claimant dashboard as cancel target', async () => {
      const claim = buildStartScreenClaim(CaseRole.CLAIMANT);
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(claim);

      const res = await request(app).get(route(PAY_HEARING_FEE_URL)).expect(200);

      expect(res.text).toContain('Pay hearing fee');
      expect(res.text).toContain(route(DASHBOARD_CLAIMANT_URL));
      expect(res.text).toContain(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION));
    });

    it('uses the defendant summary as dashboard target for a defendant', async () => {
      const claim = buildStartScreenClaim(CaseRole.DEFENDANT);
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(claim);

      const res = await request(app).get(route(PAY_HEARING_FEE_URL)).expect(200);

      expect(res.text).toContain(route(DEFENDANT_SUMMARY_URL));
    });

    it('returns the error page when the claim cannot be retrieved', async () => {
      civilServiceClientMock.retrieveClaimDetails.mockRejectedValue({response: {status: 404}});

      await request(app).get(route(PAY_HEARING_FEE_URL)).expect(500);
    });
  });

  describe('payment confirmation redirect (gateway callback)', () => {
    beforeEach(async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildClaimWithPaymentInfo());
    });

    it('clears the payment session and redirects to the success page when the payment succeeded', async () => {
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Success'});

      const res = await request(app).get(route(HEARING_FEE_PAYMENT_CONFIRMATION_URL)).expect(302);

      expect(res.header.location).toEqual(route(PAY_HEARING_FEE_SUCCESSFUL_URL));
      expect(paymentServiceMock.getFeePaymentStatus).toHaveBeenCalledWith(
        CLAIM_ID,
        PAYMENT_REFERENCE,
        FeeType.HEARING,
        expect.anything(),
      );
      expect(app.locals.draftStoreClient.del).toHaveBeenCalledWith(CLAIM_ID + FeeType.HEARING + 'userIdForPayment');
    });

    it('redirects to the unsuccessful page when the payment failed', async () => {
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({
        status: 'Failed',
        errorDescription: 'Payment method rejected',
      });

      const res = await request(app).get(route(HEARING_FEE_PAYMENT_CONFIRMATION_URL)).expect(302);

      expect(res.header.location).toEqual(route(PAY_HEARING_FEE_UNSUCCESSFUL_URL));
    });

    it('redirects to the help-with-fees selection when the user cancelled the payment', async () => {
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({
        status: 'Failed',
        errorDescription: 'Payment was cancelled by the user',
      });

      const res = await request(app).get(route(HEARING_FEE_PAYMENT_CONFIRMATION_URL)).expect(302);

      expect(res.header.location).toEqual(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION));
    });

    it('redirects to the help-with-fees selection for any other (pending/created) status', async () => {
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Initiated'});

      const res = await request(app).get(route(HEARING_FEE_PAYMENT_CONFIRMATION_URL)).expect(302);

      expect(res.header.location).toEqual(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION));
    });
  });

  describe('make payment again', () => {
    it('reuses the existing in-flight session and goes to confirmation when it already succeeded', async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Success'});

      const res = await request(app).get(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL)).expect(302);

      expect(res.header.location).toEqual(constructResponseUrlWithIdParams(CLAIM_ID, HEARING_FEE_PAYMENT_CONFIRMATION_URL));
      expect(paymentServiceMock.getFeePaymentRedirectInformation).not.toHaveBeenCalled();
    });

    it('redirects back to the existing gateway url when the session is still pending', async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Created'});

      const res = await request(app).get(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL)).expect(302);

      expect(res.header.location).toEqual(GATEWAY_NEXT_URL);
    });

    it('creates a fresh payment when the existing session has failed', async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Failed'});
      paymentServiceMock.getFeePaymentRedirectInformation.mockResolvedValue({
        paymentReference: 'RC-new',
        nextUrl: NEW_GATEWAY_NEXT_URL,
      });

      const res = await request(app).get(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL)).expect(302);

      expect(res.header.location).toEqual(NEW_GATEWAY_NEXT_URL);
      expect(paymentServiceMock.getFeePaymentRedirectInformation).toHaveBeenCalledWith(CLAIM_ID, FeeType.HEARING, expect.anything());
    });

    it('creates a new payment session when there is no in-flight payment', async () => {
      await setDraftClaim(buildClaimWithoutPaymentInfo());
      paymentServiceMock.getFeePaymentRedirectInformation.mockResolvedValue({
        paymentReference: 'RC-fresh',
        nextUrl: NEW_GATEWAY_NEXT_URL,
      });
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Created'});

      const res = await request(app).get(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL)).expect(302);

      expect(res.header.location).toEqual(NEW_GATEWAY_NEXT_URL);
    });

    it.each([false, true])('returns to help-with-fees selection after a payment error (cache expired: %s)', async expired => {
      await setDraftClaim(buildClaimWithoutPaymentInfo());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildClaimWithoutPaymentInfo());
      const key = CLAIM_ID + SESSION_USER_ID;
      paymentServiceMock.getFeePaymentRedirectInformation.mockImplementationOnce(async () => {
        if (expired) await app.locals.draftStoreClient.del(key);
        throw new Error('payment service down');
      });

      const res = await request(app).get(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL)).expect(302);

      expect(res.header.location).toEqual(constructResponseUrlWithIdParams(CLAIM_ID, HEARING_FEE_APPLY_HELP_FEE_SELECTION));
      expect(JSON.parse(await app.locals.draftStoreClient.get(key)).case_data.paymentSyncError).toBe(true);
    });
  });

  describe('payment unsuccessful page', () => {
    it('renders the unsuccessful page with a retry link', async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());

      const res = await request(app).get(route(PAY_HEARING_FEE_UNSUCCESSFUL_URL)).expect(200);

      expect(res.text).toContain('Your payment was unsuccessful');
      expect(res.text).toContain(route(HEARING_FEE_MAKE_PAYMENT_AGAIN_URL));
    });
  });

  describe('cancel hearing fee journey', () => {
    it('clears the draft and redirects to the claimant dashboard', async () => {
      await setDraftClaim(buildClaimWithPaymentInfo());

      const res = await request(app).get(route(HEARING_FEE_CANCEL_JOURNEY)).expect(302);

      expect(res.header.location).toEqual(route(DASHBOARD_CLAIMANT_URL));
      expect(app.locals.draftStoreClient.del).toHaveBeenCalled();
    });
  });

  describe('apply help with fees selection (pay fee vs apply for help)', () => {
    it('renders the selection page with a back link to the start page', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildHwfSelectionClaim());

      const res = await request(app).get(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION)).expect(200);

      expect(res.text).toContain(route(PAY_HEARING_FEE_URL));
      expect(res.text).toContain('name="option"');
    });

    it('shows a validation error when no option is selected', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildHwfSelectionClaim());

      const res = await request(app).post(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION)).send({}).expect(200);

      expect(res.text).toContain('govuk-error-message');
    });

    it('keeps review edits made during both the hearing-fee notice and its payment confirmation', async () => {
      const live = buildStartScreenClaim(CaseRole.CLAIMANT);
      live.ccdState = CaseState.HEARING_READINESS;
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(live);
      await setDraftClaim(live);
      const redis = app.locals.draftStoreClient;
      const get = redis.get.bind(redis);
      const saveReviewOnNextDraftRead = (textArea: string) => {
        jest.spyOn(redis, 'get').mockImplementationOnce(async (key: string) => {
          const beforeEdit = await get(key);
          await request(app).post(route(REQUEST_FOR_RECONSIDERATION_URL)).send({textArea})
            .expect(303).expect('Location', route(REQUEST_FOR_RECONSIDERATION_URL) + '?reviewUnavailable=true');
          return beforeEdit;
        });
      };
      const noticeText = 'My reasons for asking for a review';
      paymentServiceMock.getFeePaymentRedirectInformation.mockImplementationOnce(async () => {
        saveReviewOnNextDraftRead(noticeText);
        return {paymentReference: PAYMENT_REFERENCE, nextUrl: GATEWAY_NEXT_URL};
      });
      paymentServiceMock.getFeePaymentStatus.mockResolvedValueOnce({status: 'Success'});

      const notice = route(DASHBOARD_NOTIFICATION_REDIRECT).replace(':notificationId', '1').replace(':locationName', 'PAY_HEARING_FEE_URL');
      const confirmation = await request(app).get(notice).expect(302).expect('Location', route(HEARING_FEE_PAYMENT_CONFIRMATION_URL));
      const afterNotice = JSON.parse(await get(CLAIM_ID + SESSION_USER_ID)).case_data;
      expect(afterNotice.caseProgression.requestForReviewClaimant).toEqual({textArea: noticeText});

      const confirmationText = 'My updated reasons';
      paymentServiceMock.getFeePaymentStatus.mockImplementationOnce(async () => {
        saveReviewOnNextDraftRead(confirmationText);
        return {status: 'Success'};
      });
      const success = await request(app).get(confirmation.header.location).expect(302).expect('Location', route(PAY_HEARING_FEE_SUCCESSFUL_URL));
      const receipt = await request(app).get(success.header.location).expect(200);
      expect(receipt.text).toContain(PAYMENT_REFERENCE);
      const {case_data: cached} = JSON.parse(await get(CLAIM_ID + SESSION_USER_ID));
      expect(cached.caseProgression.requestForReviewClaimant).toEqual({textArea: confirmationText});
      expect(cached.caseProgression.hearing.paymentInformation).toMatchObject({paymentReference: PAYMENT_REFERENCE, status: 'Success'});
      expect(cached.caseProgression.hearingFeeHelpSelection.option).toBe(YesNo.NO);
      expect(cached.feeTypeHelpRequested).toBe(FeeType.HEARING);
    });

    it('starts a payment (redirects to the gateway) when the user chooses to pay the fee', async () => {
      await setDraftClaim(buildClaimWithoutPaymentInfo());
      paymentServiceMock.getFeePaymentRedirectInformation.mockResolvedValue({
        paymentReference: PAYMENT_REFERENCE,
        nextUrl: GATEWAY_NEXT_URL,
      });
      paymentServiceMock.getFeePaymentStatus.mockResolvedValue({status: 'Created'});

      const res = await request(app)
        .post(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION))
        .send({option: YesNo.NO})
        .expect(302);

      expect(res.header.location).toEqual(GATEWAY_NEXT_URL);
    });

    it('routes to the help-with-fees journey when the user chooses to apply for help', async () => {
      await setDraftClaim(buildClaimWithoutPaymentInfo());

      const res = await request(app)
        .post(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION))
        .send({option: YesNo.YES})
        .expect(302);

      expect(res.header.location).toEqual(constructResponseUrlWithIdParams(CLAIM_ID, APPLY_HELP_WITH_FEES));
    });
  });

  describe('apply help with fees - start and reference pages', () => {
    it('renders the apply-help-with-fees start page', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildHwfSelectionClaim());

      const res = await request(app).get(route(APPLY_HELP_WITH_FEES_START)).expect(200);

      expect(res.text).toContain(route(DASHBOARD_CLAIMANT_URL));
    });

    it('redirects from the start page to the reference number page', async () => {
      await setDraftClaim(buildHwfSelectionClaim());

      const res = await request(app).post(route(APPLY_HELP_WITH_FEES_START)).send({}).expect(302);

      expect(res.header.location).toEqual(route(APPLY_HELP_WITH_FEES_REFERENCE));
    });

    it('renders the reference number page', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildHwfSelectionClaim());

      const res = await request(app).get(route(APPLY_HELP_WITH_FEES_REFERENCE)).expect(200);

      expect(res.text).toContain('help with fees reference number');
    });

    it('shows a validation error when no reference option is selected', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.retrieveClaimDetails.mockResolvedValue(buildHwfSelectionClaim());

      const res = await request(app).post(route(APPLY_HELP_WITH_FEES_REFERENCE)).send({}).expect(200);

      expect(res.text).toContain('govuk-error-message');
    });

    it('returns to the selection page when the user has no reference number', async () => {
      await setDraftClaim(buildHwfSelectionClaim());

      const res = await request(app)
        .post(route(APPLY_HELP_WITH_FEES_REFERENCE))
        .send({option: YesNo.NO})
        .expect(302);

      expect(res.header.location).toEqual(route(HEARING_FEE_APPLY_HELP_FEE_SELECTION));
    });

    it('submits the help-with-fees application and goes to the confirmation page when a reference is supplied', async () => {
      await setDraftClaim(buildHwfSelectionClaim());
      civilServiceClientMock.submitEvent.mockResolvedValue(undefined);

      const res = await request(app)
        .post(route(APPLY_HELP_WITH_FEES_REFERENCE))
        .send({option: YesNo.YES, referenceNumber: 'HWF-A1B-2C3'})
        .expect(302);

      expect(res.header.location).toEqual(route(HEARING_FEE_CONFIRMATION_URL));
      expect(civilServiceClientMock.submitEvent).toHaveBeenCalled();
    });
  });

  describe('hearing fee confirmation page (help with fees)', () => {
    it('renders the confirmation with the help-with-fees reference number', async () => {
      const claim = buildClaimWithPaymentInfo();
      (claim.caseProgression as never as {helpFeeReferenceNumberForm: {referenceNumber: string}}).helpFeeReferenceNumberForm = {
        referenceNumber: 'HWF-A1B-2C3',
      };
      await setDraftClaim(claim);

      const res = await request(app).get(route(HEARING_FEE_CONFIRMATION_URL)).expect(200);

      expect(res.text).toContain('HWF-A1B-2C3');
    });
  });
});
