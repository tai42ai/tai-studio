/** Door registry sub-client. */
import { apiRoutes } from '../generated/api-routes';
import * as s from '../schemas';
import type { Transport } from './transport';

export function doorsClient(t: Transport) {
  const { req } = t;
  return {
    listDoors: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_doors.path, s.doorListing, { signal }),
  };
}
