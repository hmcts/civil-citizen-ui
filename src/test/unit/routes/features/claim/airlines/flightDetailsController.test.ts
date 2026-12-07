import express, {Response} from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import config from 'config';
import {recordAuthenticatedToken} from 'modules/oidc/requestAuthentication';
import flightDetailsController from '../../../../../../main/routes/features/claim/airlines/flightDetailsController';
import {CLAIM_DEFENDANT_COMPANY_DETAILS_URL, FLIGHT_DETAILS_URL} from 'routes/urls';
import {AppRequest} from 'models/AppRequest';
import {GenericForm} from 'form/models/genericForm';
import {FlightDetails} from 'common/models/flightDetails';
import {buildDataList, getFlightDetails, saveFlightDetails} from 'services/features/claim/delayedFlightService';
import {CivilServiceClient} from 'client/civilServiceClient';
import {OidcMiddleware} from 'modules/oidc';
import {CSRFToken} from 'modules/csrf';
import {restrictFormContentType} from 'modules/security/restrictFormContentType';
import {userInfo} from '../../../../../utils/UserDetails';
import {createMockResponse, createMockSession, getRouteHandler} from '../../../../../utils/getRouteHandler';

jest.mock('services/features/claim/delayedFlightService', () => ({
  getFlightDetails: jest.fn(),
  saveFlightDetails: jest.fn(),
  buildDataList: jest.fn(() => ''),
}));

describe('Flight details request checks', () => {
  const app = express();
  app.use(cookieParser());
  app.use(express.urlencoded({extended: false}));
  app.use(session({secret: 'flight-details-test', resave: false, saveUninitialized: false}));
  app.use((req, _res, next) => {
    (req as AppRequest).session.user = {...userInfo, roles: ['citizen']};
    next();
  });
  new OidcMiddleware().enableFor(app);
  new CSRFToken().enableFor(app);
  app.use(restrictFormContentType);
  app.get('/form-token', (_req, res) => res.send(res.locals.csrf));
  app.use(flightDetailsController);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getFlightDetails).mockResolvedValue(new FlightDetails());
  });
  afterEach(() => jest.restoreAllMocks());

  it('rejects invalid CSRF and unsupported content types before fetching airlines', async () => {
    const lookup = jest.spyOn(CivilServiceClient.prototype, 'getAirlines').mockResolvedValue([]);
    const checkAccess = jest.spyOn(CivilServiceClient.prototype, 'checkAirlineListAccess').mockResolvedValue(undefined);
    const browser = request.agent(app);
    const token = await browser.get('/form-token').expect(200);

    await browser.post(FLIGHT_DETAILS_URL).type('form').send({_csrf: 'invalid'}).expect(403);
    await browser.post(FLIGHT_DETAILS_URL).set('X-CSRF-Token', token.text).send({airline: 'Example Air'}).expect(415);
    expect(lookup).not.toHaveBeenCalled();
    expect(checkAccess).not.toHaveBeenCalled();
  });

  it('checks the token on GET and on a valid POST before rendering or saving flight details', async () => {
    const rejected = Object.assign(new Error('Unauthorised'), {status: 401});
    const lookup = jest.spyOn(CivilServiceClient.prototype, 'getAirlines').mockRejectedValue(rejected);
    const checkAccess = jest.spyOn(CivilServiceClient.prototype, 'checkAirlineListAccess').mockRejectedValue(rejected);
    const browser = request.agent(app);
    const token = await browser.get('/form-token').expect(200);

    await browser.get(FLIGHT_DETAILS_URL).expect(401);
    await browser.post(FLIGHT_DETAILS_URL).type('form').send({
      _csrf: token.text, airline: 'Example Air', flightNumber: 'AB123', year: '2023', month: '9', day: '29',
    }).expect(401);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(checkAccess).toHaveBeenCalledTimes(1);
    expect(buildDataList).not.toHaveBeenCalled();
    expect(saveFlightDetails).not.toHaveBeenCalled();
  });
});

describe('Flight details Controller', () => {
  const getHandler = getRouteHandler(flightDetailsController, 'get');
  const postHandler = getRouteHandler(flightDetailsController, 'post');
  const viewPath = 'features/claim/airlines/flight-details';
  const pageTitle = 'PAGES.FLIGHT_DETAILS.FLIGHT_DETAILS';
  let req: Partial<AppRequest>;
  let res: ReturnType<typeof createMockResponse>;
  let next: jest.Mock;
  const mockGetFlightDetails = getFlightDetails as jest.Mock;
  const mockSaveFlightDetails = saveFlightDetails as jest.Mock;
  const mockBuildDataList = buildDataList as jest.Mock;
  const airlines = [
    {airline: 'airline 1', epimsID: '1'},
    {airline: 'airline 2', epimsID: '2'},
  ];

  beforeEach(() => {
    req = {
      session: createMockSession({user: {id: 'user-id', accessToken: 'user-token'}}),
      body: {},
      query: {},
      cookies: {},
    };
    res = createMockResponse();
    next = jest.fn();
    mockGetFlightDetails.mockResolvedValue(new FlightDetails());
    mockSaveFlightDetails.mockResolvedValue(undefined);
    mockBuildDataList.mockReturnValue('');
    jest.spyOn(CivilServiceClient.prototype, 'getAirlines').mockClear().mockResolvedValue(airlines);
    jest.spyOn(CivilServiceClient.prototype, 'checkAirlineListAccess').mockClear().mockResolvedValue(undefined);
  });

  describe('on GET', () => {
    it.each([
      {query: {lang: 'cy'}, expectedLanguage: 'cy'},
      {query: {}, expectedLanguage: 'en'},
    ])('renders airline suggestions in $expectedLanguage with query $query and an English language cookie', async ({query, expectedLanguage}) => {
      req.query = query;
      req.cookies.lang = 'en';
      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(mockBuildDataList).toHaveBeenLastCalledWith(airlines, false, undefined, expectedLanguage);
      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle,
        form: expect.any(GenericForm),
        airlines,
      }));
    });

    it('should call next when loading flight details fails', async () => {
      const error = new Error('error');
      mockGetFlightDetails.mockRejectedValue(error);

      await getHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });

    it('propagates a rejected airline lookup without rendering the draft', async () => {
      const failure = Object.assign(new Error('Unauthorised'), {status: 401});
      jest.spyOn(CivilServiceClient.prototype, 'getAirlines').mockRejectedValueOnce(failure);
      await getHandler(req as AppRequest, res as unknown as Response, next);
      expect(next).toHaveBeenCalledWith(failure);
      expect(res.render).not.toHaveBeenCalled();
    });
  });

  describe('on POST', () => {
    it.each([true, false])('saves a valid form with same-request authentication %s', async verified => {
      if (verified) {
        recordAuthenticatedToken(req as AppRequest, req.session.user.accessToken, config.get<string>('services.civilService.url'));
      }
      req.body = {
        airline: 'Ryanair',
        flightNumber: '121314',
        year: '2023',
        month: '9',
        day: '29',
      };

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(CivilServiceClient.prototype.checkAirlineListAccess).toHaveBeenCalledTimes(verified ? 0 : 1);
      expect(CivilServiceClient.prototype.getAirlines).not.toHaveBeenCalled();
      expect(mockSaveFlightDetails).toHaveBeenCalledWith(req, expect.any(FlightDetails));
      expect(res.redirect).toHaveBeenCalledWith(CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    });

    it('should re-render when inputs are empty', async () => {
      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(res.render).toHaveBeenCalledWith(viewPath, expect.objectContaining({
        pageTitle,
        form: expect.any(GenericForm),
        airlines,
      }));
      const form = (res.render as jest.Mock).mock.calls[0][1].form as GenericForm<FlightDetails>;
      expect(form.hasErrors()).toBe(true);
      expect(form.errorFor('airline')).toBe('ERRORS.FLIGHT_DETAILS.AIRLINE_REQUIRED');
      expect(form.errorFor('flightNumber')).toBe('ERRORS.FLIGHT_DETAILS.FLIGHT_NUMBER_REQUIRED');
      expect(form.errorFor('year')).toBe('ERRORS.VALID_YEAR');
      expect(form.errorFor('month')).toBe('ERRORS.VALID_MONTH');
      expect(form.errorFor('day')).toBe('ERRORS.VALID_DAY');
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('propagates a rejected bearer token before saving a valid Redis-only draft', async () => {
      req.body = {airline: 'Example Air', flightNumber: 'AB123', year: '2023', month: '9', day: '29'};
      const failure = Object.assign(new Error('Unauthorised'), {status: 401});
      jest.spyOn(CivilServiceClient.prototype, 'checkAirlineListAccess').mockRejectedValueOnce(failure);
      mockSaveFlightDetails.mockClear();
      await postHandler(req as AppRequest, res as unknown as Response, next);
      expect(next).toHaveBeenCalledWith(failure);
      expect(mockSaveFlightDetails).not.toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it('should call next when the airline list fails to load for an invalid form', async () => {
      const error = new Error('error');
      jest.spyOn(CivilServiceClient.prototype, 'getAirlines').mockRejectedValue(error);

      await postHandler(req as AppRequest, res as unknown as Response, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });
});
