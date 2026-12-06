/** Error response body schemas. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One request member a validation refusal names: its location and the failure's type. */
export const refusedField = openapi.error.shape.fields.unwrap().element;
export type RefusedField = z.infer<typeof refusedField>;
