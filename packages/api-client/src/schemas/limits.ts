/** The per-person settings: the caller's own in effect (`GET /api/me/limits`) and a person's (`/api/limits/{person}`). */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

export const myLimits = openapi.myLimits;
export type MyLimits = z.infer<typeof myLimits>;

/** A counted limit: the caller's person's current count against the limit in effect. */
export type CountedLimit = MyLimits['max_agents'];

/** A person's override: each member `null` where the deployment default applies. */
export const personLimitsOverride = openapi.personLimitsOverride;
export type PersonLimitsOverride = z.infer<typeof personLimitsOverride>;

/** A person's override, the deployment defaults, the values in effect, and the person row the server resolved. */
export const personLimits = openapi.personLimits;
export type PersonLimits = z.infer<typeof personLimits>;

/** The session network reach a person's sessions open with. */
export type NetworkReach = PersonLimits['effective']['network_reach'];
