/**
 * The live lower bound a date-range END takes from its START. While the START is shown
 * and holds a valid date, and both ends are `format: date`, the END's `minDate` becomes
 * the later of its own `minDate` and the START's date, so the END's date control draws
 * no day before the START. The bound follows the START as it changes. It shapes only
 * what a form DRAWS: the validator keeps reading the declared schema and judges the
 * order itself, so an END before its START still gets the range message.
 */
import { isRecord } from '../guards';
import { rangeStartOf } from './range-ends';
import { resolveRef } from './resolve';
import type { JsonSchema } from './types';

/** The START's date an END is bounded by, or `undefined` when the END takes no bound. */
function startFloor(
  end: JsonSchema,
  byName: ReadonlyMap<string, JsonSchema>,
  values: Record<string, unknown>,
  root: JsonSchema,
): string | undefined {
  if (end.format !== 'date') return undefined;
  const start = rangeStartOf(end, byName, values, root);
  if (start?.schema.format !== 'date') return undefined;
  const ownMin = typeof end.minDate === 'string' ? end.minDate : undefined;
  return ownMin !== undefined && ownMin >= start.date ? undefined : start.date;
}

/**
 * `properties` with each range END bounded by its START's current date (module doc). A
 * property that takes no bound is returned as it is; `root` resolves `$ref`s.
 */
export function boundRangeEnds(
  properties: readonly (readonly [string, JsonSchema])[],
  value: unknown,
  root: JsonSchema,
): readonly (readonly [string, JsonSchema])[] {
  const values = isRecord(value) ? value : {};
  const byName = new Map(properties);
  return properties.map(([name, declared]) => {
    const end = resolveRef(declared, root);
    const floor = startFloor(end, byName, values, root);
    return floor === undefined ? [name, declared] : [name, { ...end, minDate: floor }];
  });
}

/**
 * The object `schema` with each range END bounded by its START's current date in `value`
 * (module doc), for a form that draws a page's fields from a narrowed copy of the schema:
 * bound the whole schema first, then narrow it, so an END on a later page keeps the
 * bound of a START on an earlier one. Validate against the declared schema, never this.
 */
export function schemaWithRangeFloors(schema: JsonSchema, value: unknown): JsonSchema {
  const properties = schema.properties;
  if (properties === undefined) return schema;
  const bounded = boundRangeEnds(Object.entries(properties), value, schema);
  return { ...schema, properties: Object.fromEntries(bounded) };
}
