export interface CCDFlightDelayDetails {
  nameOfAirline: string;
  flightNumber: string;
  scheduledDate: string;
}

export interface AirlineList {
  airline: string;
  epimsID: string;
}

export const isSelectableAirline = (item: AirlineList): boolean => item.airline !== 'OTHER';
