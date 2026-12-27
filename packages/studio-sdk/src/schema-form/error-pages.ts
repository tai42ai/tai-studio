/**
 * Where a stepped form's validation errors sit: the top-level field an error path belongs
 * to, and the first page that carries an errored field.
 */
import type { SchemaFormErrors } from './types';

/** One page of a stepped form: the top-level fields it shows. */
export interface FormPageFields {
  readonly fields: readonly string[];
}

/**
 * The top-level field of `fields` (the form's own field names) an error path belongs to:
 * the one it names, or the one a nested path (`address.street`, `tags[0]`) starts with. A
 * field's name may itself hold a `.` or a `[`, so the longest such name is the field.
 * `undefined` when the path belongs to none of them.
 */
export function errorPathField(path: string, fields: readonly string[]): string | undefined {
  let owner: string | undefined;
  for (const field of fields) {
    const owns = path === field || path.startsWith(`${field}.`) || path.startsWith(`${field}[`);
    if (owns && (owner === undefined || field.length > owner.length)) owner = field;
  }
  return owner;
}

/** The index of the first page whose fields carry an error, or `-1` when none does. */
export function firstPageWithError(
  pages: readonly FormPageFields[],
  errors: SchemaFormErrors,
): number {
  const fields = pages.flatMap((page) => page.fields);
  const errored = new Set(Object.keys(errors).map((path) => errorPathField(path, fields)));
  return pages.findIndex((page) => page.fields.some((field) => errored.has(field)));
}
