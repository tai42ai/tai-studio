/** The check of a string value against its JSON Schema `format`. */
import type { FormErrorValues } from './error-words';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The `YYYY-MM-DD` shape of a `date` value, checked before its calendar validity. */
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** `HH:MM[:SS]` as a time control gives it, with the fraction and offset RFC 3339 adds. */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The format a `value` breaks where it is held to the string `format`, or `undefined` when it holds. */
export function brokenFormat(
  format: string,
  value: string,
): FormErrorValues['format']['format'] | undefined {
  switch (format) {
    case 'email':
      return EMAIL_RE.test(value) ? undefined : format;
    case 'uri':
    case 'uri-reference':
      try {
        new URL(value, 'https://base.invalid');
        return undefined;
      } catch {
        return 'uri';
      }
    case 'uuid':
      return UUID_RE.test(value) ? undefined : format;
    case 'date':
      return DATE_RE.test(value) && !Number.isNaN(Date.parse(value)) ? undefined : format;
    case 'time':
      return TIME_RE.test(value) ? undefined : format;
    case 'date-time':
      return Number.isNaN(Date.parse(value)) ? format : undefined;
    default:
      return undefined;
  }
}
