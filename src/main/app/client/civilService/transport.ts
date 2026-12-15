import type {AxiosResponse} from 'axios';
import type {AppRequest} from 'common/models/AppRequest';
import {executeRequest, RequestErrorHandler} from 'client/common/civilServiceRequest';
import type {CivilServiceClient} from '../civilServiceClient';

// Each operation uses the current Axios instance and only the client methods it calls.
export type CivilServiceTransport<Method extends keyof CivilServiceClient = never> =
  Pick<CivilServiceClient, 'client' | 'getConfig' | Method>;

const {Logger} = require('@hmcts/nodejs-logging');
export const logger = Logger.getLogger('civilServiceClient');

export function authenticatedGet<T>(
  transport: CivilServiceTransport,
  url: string,
  req: AppRequest,
  onError: RequestErrorHandler,
): Promise<AxiosResponse<T>> {
  return executeRequest(() => transport.client.get<T>(url, transport.getConfig(req)), onError);
}

export function authenticatedPost<T>(
  transport: CivilServiceTransport,
  url: string,
  data: unknown,
  req: AppRequest,
  onError: RequestErrorHandler,
): Promise<AxiosResponse<T>> {
  return executeRequest(() => transport.client.post<T>(url, data, transport.getConfig(req)), onError);
}

export function authenticatedPut<T>(
  transport: CivilServiceTransport,
  url: string,
  data: unknown,
  req: AppRequest,
  onError: RequestErrorHandler,
): Promise<AxiosResponse<T>> {
  return executeRequest(() => transport.client.put<T>(url, data, transport.getConfig(req)), onError);
}
