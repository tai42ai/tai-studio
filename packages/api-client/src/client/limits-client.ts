/** The per-person settings sub-client: the caller's own limits in effect and its current counts. */
import { apiRoutes } from '../generated/api-routes';
import { myLimits } from '../schemas/limits';
import type { Transport } from './transport';

export function limitsClient(t: Transport) {
  const { req } = t;
  return {
    getMyLimits: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_me_limits.path, myLimits, { signal }),
  };
}
