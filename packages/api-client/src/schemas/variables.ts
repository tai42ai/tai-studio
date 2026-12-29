/** The variables: a member's own named values, which their code reads. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One variable; a secret's `value` is null, and its `has_value` false where it was emptied. */
export const variable = openapi.variableView;
export type Variable = z.infer<typeof variable>;

/** The variables in the caller's reach, in name order. */
export const variableList = openapi.variableListView;
export type VariableList = z.infer<typeof variableList>;

/** The create's body; `secret` is set here for good. */
export const variableCreate = openapi.variableCreate;
export type VariableCreate = z.input<typeof variableCreate>;

export const variableDeleted = openapi.variableDeleted;
