/** The per-person settings sub-client: the caller's own limits in effect, and a person's override (administrator). */
import { apiRoutes, buildPath } from '../generated/api-routes';
import { myLimits, personLimits, type PersonLimitsOverride } from '../schemas/limits';
import type { Transport } from './transport';

export function limitsClient(t: Transport) {
  const { req } = t;
  return {
    getMyLimits: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_me_limits.path, myLimits, { signal }),
    // `person` is a member id or any principal id of a person; the server resolves the row.
    getPersonLimits: (person: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_limits_person.path, { person }), personLimits, { signal }),
    // A member set writes it, `null` clears it to the deployment default, an absent one stays.
    setPersonLimits: (person: string, override: Partial<PersonLimitsOverride>) =>
      req(buildPath(apiRoutes.put_api_limits_person.path, { person }), personLimits, {
        method: 'PUT',
        body: override,
      }),
  };
}
