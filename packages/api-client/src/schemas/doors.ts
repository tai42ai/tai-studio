/** The door registry's schemas (`GET /api/doors`). */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/**
 * One door: where a request — or a start no request makes — enters the platform. `identity`
 * says who an act through it runs as, `thread` what a request on it may continue,
 * `may_start` the runs it starts at entry, `studio_page` the Studio page token that lists
 * its records (`null` for none) and `owner` what registered it.
 */
export const doorDeclaration = openapi.doorDeclaration;
export type DoorDeclaration = z.infer<typeof doorDeclaration>;

/** `GET /api/doors` — every registered door, in the registry's order. */
export const doorListing = openapi.doorListing;
export type DoorListing = z.infer<typeof doorListing>;
