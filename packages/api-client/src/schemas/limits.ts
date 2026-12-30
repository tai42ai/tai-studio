/** The per-person settings: the caller's own in effect (`GET /api/me/limits`) and a person's (`/api/limits/{person}`). */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** `share_with_everyone` is whether the caller may share a thing with every principal. */
export const meLimits = openapi.myLimits;
export type MeLimits = z.infer<typeof meLimits>;

/** A counted limit: the caller's person's current count against the limit in effect. */
export type CountedLimit = MeLimits['max_agents'];

/** A person's override: each member `null` where the deployment default applies. */
export const personLimitsOverride = openapi.personLimitsOverride;
export type PersonLimitsOverride = z.infer<typeof personLimitsOverride>;

/** A person's override, the deployment defaults, the values in effect, and the person row the server resolved. */
export const personLimits = openapi.personLimits;
export type PersonLimits = z.infer<typeof personLimits>;

/** The session network reach a person's sessions open with. */
export type NetworkReach = PersonLimits['effective']['network_reach'];

/** How far a person may set an agent's environment: the base image only, or a custom one. */
export type EnvironmentReach = PersonLimits['effective']['environment_reach'];
