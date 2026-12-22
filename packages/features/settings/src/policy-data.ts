/**
 * The `policy_data` key/value model for the policy section: the authored-fields
 * contract, the seeding of its rows, and the pure field computation that turns
 * the section's edit state into the create/edit request's policy fields.
 */
import type { TemplatedText } from '@tai42/api-client';
import { type KeyValueRow, keyValueRowsToObject } from '@tai42/studio-sdk';

/**
 * The subset of the create/edit body the policy section owns. An ABSENT field is not
 * authored (the PATCH-style PUT preserves its stored value); an explicit `null`
 * is an EXPLICIT CLEAR, emitted only by the edit-mode "Remove condition" / "Clear
 * policy data" affordances — an emptied input alone never clears.
 */
export interface PolicyFields {
  policy_data?: Record<string, unknown> | null;
  condition?: TemplatedText | null;
}

/** Pre-fill for the edit dialog (from the key's `tokens-payload` record). */
export interface PolicySeed {
  readonly policy_data?: unknown;
  readonly condition?: TemplatedText | null;
}

/** A non-null, non-array object — the shape a stored `policy_data` takes. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Seed editor rows from a stored JSON object (stringifying non-string values). */
export function objectToRows(value: unknown): KeyValueRow[] {
  if (!isPlainObject(value)) return [];
  return Object.entries(value).map(([key, raw]) => ({
    key,
    value: typeof raw === 'string' ? raw : JSON.stringify(raw),
  }));
}

/**
 * The authored policy fields for the section's current edit state. An UNTOUCHED
 * field re-emits the stored value BYTE-FOR-BYTE (via OMIT for the condition, and the
 * verbatim-seed branch for policy data): the row form cannot distinguish a stored
 * string `"7"` from the number `7`, so re-serializing an untouched field would
 * silently coerce a stored value's JSON type. An explicit clear emits `null`.
 */
export function computePolicyFields(input: {
  readonly policyDataCleared: boolean;
  readonly policyDataEdited: boolean;
  readonly seededPolicyDataValue: Record<string, unknown> | undefined;
  readonly policyRows: readonly KeyValueRow[];
  readonly conditionCleared: boolean;
  readonly conditionEdited: boolean;
  readonly condition: TemplatedText | null;
}): PolicyFields {
  const out: PolicyFields = {};

  if (input.policyDataCleared) {
    out.policy_data = null;
  } else if (input.policyDataEdited) {
    const policyData = keyValueRowsToObject(input.policyRows);
    if (Object.keys(policyData).length > 0) out.policy_data = policyData;
  } else if (input.seededPolicyDataValue !== undefined) {
    // Pristine editor in edit mode: re-emit the stored object VERBATIM so a save
    // that never touched policy data cannot coerce a stored value's JSON type.
    out.policy_data = input.seededPolicyDataValue;
  }

  if (input.conditionCleared) {
    out.condition = null;
  } else if (input.conditionEdited) {
    // The control keeps content XOR id and preserves untouched kwargs verbatim, so
    // the emitted value is exactly what the author sees.
    if (input.condition !== null) out.condition = input.condition;
  }
  // Untouched: OMIT (the PATCH-style PUT preserves the stored condition byte-for-byte).
  return out;
}
