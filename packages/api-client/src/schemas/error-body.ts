/** Error response body schemas. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** The request-body member a refusal is about. */
export const refusedMember = openapi.error.shape.field.unwrap();

/** One request member a validation refusal names: its location and the failure's type. */
export const refusedField = openapi.error.shape.fields.unwrap().element;
export type RefusedField = z.infer<typeof refusedField>;
