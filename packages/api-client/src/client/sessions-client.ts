/** The sessions sub-client: the caller's own sessions, as the pickers that name one read them. */
import { apiRoutes } from '../generated/api-routes';
import { sessionListing } from '../schemas/sessions';
import type { Transport } from './transport';

export function sessionsClient(t: Transport) {
  const { req } = t;
  return {
    listSessions: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_sessions.path, sessionListing, { signal }),
  };
}
