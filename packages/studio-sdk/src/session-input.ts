/**
 * The "Input" field of a record that reaches an agent or a session: the JSON object
 * `{text, attachments}` the session receives. The field holds the save on text that is no
 * JSON object or states a number that cannot be held exactly; what else the object carries is
 * the server's to check, its refusal shown under the field.
 */
import type { SessionInput } from '@tai42/api-client';

import { inexactNumberError } from './exact-json';

/** The field's error on text that is no JSON object. */
export const SESSION_INPUT_INVALID = 'Enter a JSON object.';

export type SessionInputResult<T extends SessionInput | null> =
  { readonly ok: true; readonly input: T } | { readonly ok: false; readonly message: string };

/**
 * The input the field's text holds: a JSON object, or `null` for blank text where the input
 * is optional; blank text where it is required, and any other text, is no JSON object. An
 * object with a number that cannot be held exactly is refused, the number named.
 */
export function parseSessionInput(
  raw: string,
  options: { readonly required: true },
): SessionInputResult<SessionInput>;
export function parseSessionInput(
  raw: string,
  options: { readonly required: false },
): SessionInputResult<SessionInput | null>;
export function parseSessionInput(
  raw: string,
  { required }: { readonly required: boolean },
): SessionInputResult<SessionInput | null> {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return required ? { ok: false, message: SESSION_INPUT_INVALID } : { ok: true, input: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, message: SESSION_INPUT_INVALID };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: SESSION_INPUT_INVALID };
  }
  const inexact = inexactNumberError(trimmed);
  if (inexact !== undefined) return { ok: false, message: inexact };
  // The object's members are the server's to check; a refusal names `input`.
  return { ok: true, input: parsed };
}
