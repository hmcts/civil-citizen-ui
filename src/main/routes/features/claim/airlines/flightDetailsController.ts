import {NextFunction, RequestHandler, Response, Router} from 'express';
import {GenericForm} from '../../../../common/form/models/genericForm';
import {CLAIM_DEFENDANT_COMPANY_DETAILS_URL, FLIGHT_DETAILS_URL} from '../../../urls';
import {AppRequest} from 'models/AppRequest';
import {buildDataList, getFlightDetails, saveFlightDetails} from 'services/features/claim/delayedFlightService';
import {FlightDetails} from 'common/models/flightDetails';
import {CivilServiceClient} from 'client/civilServiceClient';
import config from 'config';
import {hasAuthenticatedToken} from 'modules/oidc/requestAuthentication';

const flightDetailsController = Router();
const flightDetailsPath = 'features/claim/airlines/flight-details';
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);
const pageTitle= 'PAGES.FLIGHT_DETAILS.FLIGHT_DETAILS';

const renderFlightDetails = async (req: AppRequest, res: Response, form: GenericForm<FlightDetails>) => {
  const lng = req.query.lang ? req.query.lang : req.cookies.lang;
  const airlines = await civilServiceClient.getAirlines(req);
  const datalist = buildDataList(airlines, form.hasFieldError('airline'), form.model.airline, lng);
  res.render(flightDetailsPath, {form, today: new Date(), airlines, datalist, pageTitle});
};

flightDetailsController.get(FLIGHT_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const flightDetails = await getFlightDetails(req);
    await renderFlightDetails(req, res, new GenericForm(flightDetails));
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

flightDetailsController.post(FLIGHT_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const {airline, flightNumber, year, month, day} = req.body;
    const flightDetails = new FlightDetails(airline, flightNumber, year, month, day);
    const form = new GenericForm(flightDetails);

    form.validateSync();
    if (form.hasErrors()) {
      await renderFlightDetails(req, res, form);
    } else {
      // If all draft reads came from Redis, Civil Service has yet to check this request's token.
      if (!hasAuthenticatedToken(req, civilServiceApiBaseUrl)) {
        await civilServiceClient.checkAirlineListAccess(req);
      }
      await saveFlightDetails(req, flightDetails);
      res.redirect(CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default flightDetailsController;
