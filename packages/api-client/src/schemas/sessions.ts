/** The caller's sessions (`GET /api/sessions`), newest first. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

export const sessionListing = openapi.sessionListing;
export type SessionListing = z.infer<typeof sessionListing>;
export type SessionSummary = SessionListing['items'][number];
