/** The check of a string value against its JSON Schema `format`. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The `YYYY-MM-DD` shape of a `date` value, checked before its calendar validity. */
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** `HH:MM[:SS]` as a time control gives it, with the fraction and offset RFC 3339 adds. */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The message for a `value` that breaks the string `format`, or `undefined` when it holds. */
export function formatError(format: string, value: string): string | undefined {
  switch (format) {
    case 'email':
      return EMAIL_RE.test(value) ? undefined : 'must be a valid email address';
    case 'uri':
    case 'uri-reference':
      try {
        new URL(value, 'https://base.invalid');
        return undefined;
      } catch {
        return 'must be a valid URI';
      }
    case 'uuid':
      return UUID_RE.test(value) ? undefined : 'must be a valid UUID';
    case 'date':
      return DATE_RE.test(value) && !Number.isNaN(Date.parse(value))
        ? undefined
        : 'must be a valid date (YYYY-MM-DD)';
    case 'time':
      return TIME_RE.test(value) ? undefined : 'must be a valid time (HH:MM)';
    case 'date-time':
      return Number.isNaN(Date.parse(value)) ? 'must be a valid date-time' : undefined;
    default:
      return undefined;
  }
}
