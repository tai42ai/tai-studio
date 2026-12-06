/** The caller's per-person settings in effect (`GET /api/me/limits`). */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

export const myLimits = openapi.myLimits;
export type MyLimits = z.infer<typeof myLimits>;

/** A counted limit: the caller's person's current count against the limit in effect. */
export type CountedLimit = MyLimits['max_agents'];
