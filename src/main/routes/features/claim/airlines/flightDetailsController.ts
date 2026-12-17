import {NextFunction, RequestHandler, Response, Router} from 'express';
import {GenericForm} from '../../../../common/form/models/genericForm';
import {CLAIM_DEFENDANT_COMPANY_DETAILS_URL, FLIGHT_DETAILS_URL} from 'routes/features/claim/urls';
import {AppRequest} from 'models/AppRequest';
import {buildDataList, getFlightDetails, saveFlightDetails} from 'services/features/claim/delayedFlightService';
import {FlightDetails} from 'common/models/flightDetails';
import {CivilServiceClient} from 'client/civilServiceClient';
import config from 'config';
import {AirlineList} from 'common/models/airlines/flights';

const flightDetailsController = Router();
const flightDetailsPath = 'features/claim/airlines/flight-details';
const civilServiceApiBaseUrl = config.get<string>('services.civilService.url');
const civilServiceClient: CivilServiceClient = new CivilServiceClient(civilServiceApiBaseUrl);
const pageTitle= 'PAGES.FLIGHT_DETAILS.FLIGHT_DETAILS';

flightDetailsController.get(FLIGHT_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const flightDetails = await getFlightDetails(req);
    const form = new GenericForm(flightDetails);
    const airlines = await civilServiceClient.getAirlines(req);
    const datalist = buildDataList(airlines, form.hasFieldError('airline'), flightDetails.airline, lng);
    res.render(flightDetailsPath, {form, today: new Date(), airlines, datalist, pageTitle});
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

flightDetailsController.post(FLIGHT_DETAILS_URL, (async (req: AppRequest, res: Response, next: NextFunction) => {
  try {
    const lng = req.query.lang ? req.query.lang : req.cookies.lang;
    const airlines: AirlineList[] = await civilServiceClient.getAirlines(req);
    const {airline, flightNumber, year, month, day} = req.body;
    const flightDetails = new FlightDetails(airline, flightNumber, year, month, day);
    const form = new GenericForm(flightDetails);

    form.validateSync();
    if (form.hasErrors()) {
      const datalist = buildDataList(airlines, form.hasFieldError('airline'), airline, lng);
      res.render(flightDetailsPath, {form, today: new Date(), airlines, datalist, pageTitle});
    } else {
      await saveFlightDetails(req, flightDetails);
      res.redirect(CLAIM_DEFENDANT_COMPANY_DETAILS_URL);
    }
  } catch (error) {
    next(error);
  }
}) as RequestHandler);

export default flightDetailsController;
