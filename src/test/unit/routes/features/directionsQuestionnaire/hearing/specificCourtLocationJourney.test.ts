import config from 'config';
import type {Express} from 'express';
import nock from 'nock';
import request from 'supertest';
import {getUserDetails} from 'app/auth/user/oidc';
import {constructResponseUrlWithIdParams} from 'common/utils/urlFormatter';
import {CALLBACK_URL, DASHBOARD_URL, DQ_COURT_LOCATION_URL, SIGN_IN_URL} from 'routes/urls';

jest.mock('modules/utilityService', () => ({
  ...jest.requireActual('modules/utilityService'),
  getRedisStoreForSession: () => new (jest.requireActual('express-session').MemoryStore)(),
}));
jest.mock('app/auth/launchdarkly/launchDarklyClient');

describe('directions questionnaire court locations through the registered contact guard', () => {
  let app: Express;

  beforeAll(async () => {
    // The app skips contactUsGuard in test mode.
    jest.replaceProperty(process, 'env', {...process.env, NODE_ENV: 'production'});
    app = (await import('../../../../../../main/app')).app;
  }, 60_000);

  afterAll(() => {
    jest.restoreAllMocks();
    nock.cleanAll();
  });

  it('authenticates each case GET, reuses the court options and sends a rejected session to sign-in', async () => {
    const caseId = '1234567890123456';
    const caseData = {id: caseId, case_data: {}};
    const grant = {access_token: 'court-token', id_token: config.get<string>('citizenRoleToken')};
    await app.locals.draftStoreClient.set(caseId + getUserDetails(grant).id, JSON.stringify(caseData));

    const tokenUrl = new URL(config.get<string>('services.idam.tokenURL'));
    nock(tokenUrl.origin).post(tokenUrl.pathname).reply(200, grant);
    const browser = request.agent(app).set('X-Forwarded-Proto', 'https');
    const login = await browser.get(CALLBACK_URL).query({code: 'court-test'}).expect(302).expect('Location', DASHBOARD_URL);
    // Supertest uses HTTP, so it cannot send the Secure session cookie automatically.
    const session = login.get('Set-Cookie').find(cookie => cookie.startsWith('citizen-ui-session='));
    browser.set('Cookie', session.split(';')[0]);

    const provider = () => nock(config.get<string>('services.civilService.url'), {reqheaders: {authorization: 'Bearer court-token'}});
    const casePath = `/cases/${caseId}`;
    provider().persist().get(`${casePath}/userCaseRoles`).reply(200, ['[CLAIMANT]']);
    const venues = jest.fn(() => [{code: 'C1', label: 'Example County Court'}]);
    provider().persist().get('/locations/courtLocations').reply(200, venues);

    const page = constructResponseUrlWithIdParams(caseId, DQ_COURT_LOCATION_URL);
    const option = /<option value="Example County Court">\s*Example County Court\s*<\/option>/;
    for (let visit = 0; visit < 2; visit++) {
      const caseLookup = provider().get(casePath).reply(200, caseData);
      await browser.get(page).expect(200).expect(option);
      caseLookup.done();
      expect(venues).toHaveBeenCalledTimes(1);
    }

    const denied = provider().get(casePath).reply(401);
    await browser.get(page).expect(302).expect('Location', SIGN_IN_URL);
    denied.done();
    expect(venues).toHaveBeenCalledTimes(1);
  });
});
