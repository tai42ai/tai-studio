/**
 * Parse a JSON-object textarea shared by the hooks write forms. Blank yields
 * `undefined` so each caller decides whether that means `{}` or an omitted field;
 * a parse failure or a non-object value throws a loud message naming the field,
 * so bad input blocks submit before any request fires.
 */
import { inexactNumberError, parseJsonObjectText } from '@tai42/studio-sdk';

/**
 * Parse `raw` as a JSON object. Blank returns `undefined`. Unparseable JSON, or a
 * value that is not a plain object, throws an `Invalid JSON: …` error whose tail
 * names `label` (the field the value came from); a number that cannot be held
 * exactly throws an error naming the number.
 */
export function parseJsonObject(raw: string, label: string): Record<string, unknown> | undefined {
  const value = parseJsonObjectText(raw, label);
  const inexact = value === undefined ? undefined : inexactNumberError(raw);
  if (inexact !== undefined) throw new Error(inexact);
  return value;
}
