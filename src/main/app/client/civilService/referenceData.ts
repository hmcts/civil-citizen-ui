import type {AppRequest} from 'common/models/AppRequest';
import {CIVIL_SERVICE_AIRLINES_URL, CIVIL_SERVICE_COURT_LOCATIONS} from '../civilServiceUrls';
import {plainToInstance} from 'class-transformer';
import {CourtLocation} from 'models/courts/courtLocations';
import {CivilServiceTransport, authenticatedGet} from './transport';

export async function getAirlines(transport: CivilServiceTransport, req: AppRequest): Promise<unknown> {
  const response = await authenticatedGet(
    transport,
    CIVIL_SERVICE_AIRLINES_URL,
    req,
    `Error when getting airline list - req.params.id - ${req.params.id}`,
  );
  return response.data;
}

export async function getCourtLocations(transport: CivilServiceTransport, req: AppRequest): Promise<CourtLocation[]> {
  const response = await authenticatedGet(
    transport,
    CIVIL_SERVICE_COURT_LOCATIONS,
    req,
    'Error when getting court location',
  );
  return plainToInstance(CourtLocation, response.data as object[]);
}
