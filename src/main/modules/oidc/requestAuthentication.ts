import {AppRequest} from 'models/AppRequest';

// Civil Service must accept the bearer token on each request that uses the shared cache.
const verifiedTokens = new WeakMap<AppRequest, {token: string; baseUrl: string}>();

export const recordAuthenticatedToken = (req: AppRequest, token: string | undefined, baseUrl: string): void => {
  if (token && token === req.session?.user?.accessToken) {
    verifiedTokens.set(req, {token, baseUrl});
  }
};

export const hasAuthenticatedToken = (req: AppRequest, baseUrl: string): boolean => {
  const verified = verifiedTokens.get(req);
  return verified !== undefined && verified.baseUrl === baseUrl && verified.token === req.session?.user?.accessToken;
};

export const forgetAuthenticatedToken = (req: AppRequest): void => {
  verifiedTokens.delete(req);
};
