/**
 * The `policy_data` key/value model for the policy section: the authored-fields
 * contract, the values of a stored `policy_data` a person edits, and the pure field
 * computation that turns the section's edit state into the create/edit request's
 * policy fields.
 */
import { serverOwnedPolicyClaims, type TemplatedText } from '@tai42/api-client';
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
  readonly policy_data?: Record<string, unknown> | null;
  readonly condition?: TemplatedText | null;
}

/** A non-null, non-array object — the shape a stored `policy_data` takes. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const SERVER_OWNED: ReadonlySet<string> = new Set(serverOwnedPolicyClaims);

/** The stored values a person owns: every one but the claims the server keeps by itself. */
export function editablePolicyData(stored: PolicySeed['policy_data']): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(stored ?? {}).filter(([name]) => !SERVER_OWNED.has(name)),
  );
}

/**
 * The authored policy fields for the section's current edit state. An UNTOUCHED
 * field is OMITTED, so the PATCH-style PUT keeps what is stored when the save lands,
 * a change made since the dialog opened included. An explicit clear emits `null`.
 */
export function computePolicyFields(input: {
  readonly policyDataCleared: boolean;
  readonly policyDataEdited: boolean;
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
  }

  if (input.conditionCleared) {
    out.condition = null;
  } else if (input.conditionEdited) {
    // The control keeps content XOR id and preserves untouched kwargs verbatim, so
    // the emitted value is exactly what the author sees.
    if (input.condition !== null) out.condition = input.condition;
  }
  return out;
}
