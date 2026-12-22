/**
 * The top-level fields of a form value change: which ones it touched, and laying the ones a
 * form draws over a value that holds more.
 */
import { isRecord } from '../guards';

/** The top-level keys whose value differs between the previous and next form value; a
 * value that is not an object reads as empty. */
export function changedTopLevelKeys(previous: unknown, next: unknown): string[] {
  const before = isRecord(previous) ? previous : {};
  const after = isRecord(next) ? next : {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((key) => before[key] !== after[key]);
}

/** `value` with its fields `names` as `next` holds them, a field `next` lacks left out; a
 * field `value` has keeps its place. A value that is not an object reads as empty. */
export function withFieldsOf(
  value: unknown,
  next: unknown,
  names: readonly string[],
): Record<string, unknown> {
  const current = isRecord(value) ? value : {};
  const changed = isRecord(next) ? next : {};
  // Built from entries so every field name, `__proto__` included, lands as an own key; a
  // field entered twice keeps its first place and its last value.
  return Object.fromEntries([
    ...Object.entries(current).filter(
      ([name]) => !names.includes(name) || Object.hasOwn(changed, name),
    ),
    ...Object.entries(changed).filter(([name]) => names.includes(name)),
  ]);
}
