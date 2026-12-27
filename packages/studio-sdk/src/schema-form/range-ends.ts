/**
 * The two ends of a date RANGE as read from a form's current values: the START an END
 * names in `rangeStart`, and each end's written date. The validator (order and span)
 * and the END's drawn lower bound read a range through this one reading.
 */
import { ownValue } from '../guards';
import { formatError } from './formats';
import { resolveRef } from './resolve';
import type { JsonSchema } from './types';
import { isFieldVisible } from './visibility';

const WRITTEN_DATE_RE = /^(\d{4}-\d{2}-\d{2})[Tt]/;

/**
 * The written `YYYY-MM-DD` date of a range end's value: a `date` value as is, a
 * `date-time` value's leading date. `undefined` when the value does not pass its own
 * format check (that field's own validation reports it).
 */
export function writtenDate(schema: JsonSchema, value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (schema.format === 'date') return formatError('date', value) === undefined ? value : undefined;
  if (schema.format === 'date-time' && formatError('date-time', value) === undefined) {
    return WRITTEN_DATE_RE.exec(value)?.[1];
  }
  return undefined;
}

/** The START of a range, as {@link rangeStartOf} reads it. */
export interface RangeStart {
  /** The START's property name. */
  readonly name: string;
  /** The START's schema, `$ref` resolved. */
  readonly schema: JsonSchema;
  /** The START value's written date. */
  readonly date: string;
}

/**
 * The START the resolved `end` schema names in `rangeStart`, looked up among its
 * `siblings` and read from `values`. `undefined` when `end` names no START, the named
 * START is not a sibling or is hidden for the `filled` values, or its value has no written
 * date. `root` resolves `$ref`s.
 */
export function rangeStartOf(
  end: JsonSchema,
  siblings: ReadonlyMap<string, JsonSchema>,
  values: Record<string, unknown>,
  root: JsonSchema,
  filled: Record<string, unknown> = values,
): RangeStart | undefined {
  const name = end.rangeStart;
  if (typeof name !== 'string') return undefined;
  const declared = siblings.get(name);
  if (declared === undefined || !isFieldVisible(declared, filled)) return undefined;
  const schema = resolveRef(declared, root);
  const date = writtenDate(schema, ownValue(values, name));
  return date === undefined ? undefined : { name, schema, date };
}
