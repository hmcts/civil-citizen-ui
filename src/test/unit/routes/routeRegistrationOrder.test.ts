import express, {Router} from 'express';
import request from 'supertest';
import routes from 'routes/routes';
import cancelUnissuedClaimController from 'routes/features/cancelUnissuedClaim/cancelUnissuedClaimController';
import claimFeeBreakDownController from 'routes/features/claim/payment/claimFeeBreakDownController';
import claimFeeMakePaymentAgainController from 'routes/features/claim/payment/claimFeeMakePaymentAgainController';
import interestStartDateController from 'routes/features/claim/interest/interestStartDateController';
import eligibleController from 'routes/features/public/eligibility/eligibleController';
import youCanUseServiceController from 'routes/features/public/eligibility/youCanUseServiceController';
import respondSettlementAgreementController from 'routes/features/settlementAgreement/respondSettlementAgreementController';

// These services import the Express app. Stubbing them lets this test load the route
// registry without booting session storage.
jest.mock('services/features/generalApplication/generalApplicationService', () => new Proxy({}, {get: () => jest.fn()}));
jest.mock('services/features/generalApplication/response/generalApplicationResponseStoreService', () => new Proxy({}, {get: () => jest.fn()}));

type RouterWithStack = Router & {stack?: Array<{handle: RouterWithStack}>};

const mountedRouters = (router: Router): Router[] => {
  const stack = (router as RouterWithStack).stack ?? [];
  return stack
    .map(layer => layer.handle)
    .filter((handle): handle is Router => Array.isArray((handle as RouterWithStack).stack));
};

const registeredControllers = routes.flatMap(router => mountedRouters(router));

describe('route registration order', () => {
  it('mounts every controller from the previous registry', () => {
    expect(registeredControllers).toHaveLength(369);
  });

  it('matches a route through the composed registry', async () => {
    const app = express();
    app.use(routes);

    const response = await request(app).get('/home');

    expect(response.status).not.toBe(404);
  });

  it('registers the cancelled unissued claim guard before the claim fee payment routers', () => {
    const cancelIndex = registeredControllers.indexOf(cancelUnissuedClaimController);
    const feeIndex = registeredControllers.indexOf(claimFeeBreakDownController);
    const payAgainIndex = registeredControllers.indexOf(claimFeeMakePaymentAgainController);

    expect(cancelIndex).toBeGreaterThanOrEqual(0);
    expect(cancelIndex).toBeLessThan(feeIndex);
    expect(cancelIndex).toBeLessThan(payAgainIndex);
  });

  it('registers the eligible page before the you can use this service page', () => {
    const eligibleIndex = registeredControllers.indexOf(eligibleController);
    const youCanUseIndex = registeredControllers.indexOf(youCanUseServiceController);

    expect(eligibleIndex).toBeGreaterThanOrEqual(0);
    expect(eligibleIndex).toBeLessThan(youCanUseIndex);
  });

  it('keeps the controllers that were mounted twice', () => {
    const timesMounted = (controller: Router) => registeredControllers.filter(mounted => mounted === controller).length;

    expect(timesMounted(interestStartDateController)).toBe(2);
    expect(timesMounted(respondSettlementAgreementController)).toBe(2);
  });
});
