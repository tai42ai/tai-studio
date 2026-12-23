/** Structural equality over JSON values. */
import { isRecord, ownValue } from './guards';

/**
 * Whether two JSON values are equal: arrays by position, objects by key in any order. An
 * undefined member equals an absent one, since JSON text drops it.
 */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => jsonEqual(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => jsonEqual(ownValue(a, key), ownValue(b, key)));
  }
  return false;
}
