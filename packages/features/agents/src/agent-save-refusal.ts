/**
 * Where the editor shows a refused save: the server's text under the control of the
 * request-body member the refusal body names (its `field`, else its first `fields`
 * entry's first location segment), or under the footer — a refusal that names
 * no member, or one the editor has no control for. A `409` is a conflict: under its member
 * where the body names one, else under the footer with Reload where the form has one. A
 * refusal whose field has no control on screen shows under the footer.
 */
import { ApiError, refusedFieldFromError, refusedFieldsFromError } from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';

export type AgentField = 'name' | 'kind' | 'tools' | 'network' | 'kindSettings';

export interface SaveRefusal {
  readonly message: string;
  /** The field the refusal names, or `null` for one shown under the footer. */
  readonly field: AgentField | null;
  readonly conflict: boolean;
}

/** The editor's control of each request-body member a refusal may name. */
const MEMBER_FIELDS: ReadonlyMap<string, AgentField> = new Map([
  ['name', 'name'],
  ['kind', 'kind'],
  ['tools', 'tools'],
  ['network', 'network'],
  ['kind_settings', 'kindSettings'],
]);

/** The request-body member a refusal names: its `field`, else its first `fields` entry's. */
function refusedMemberOf(error: unknown): string | null {
  const field = refusedFieldFromError(error);
  if (field !== null) return field;
  const segment = refusedFieldsFromError(error)?.[0]?.loc[0];
  return typeof segment === 'string' ? segment : null;
}

/** The refusal of a save. */
export function saveRefusalOf(error: unknown): SaveRefusal {
  const member = refusedMemberOf(error);
  return {
    message: errorMessage(error),
    field: member === null ? null : (MEMBER_FIELDS.get(member) ?? null),
    conflict: error instanceof ApiError && error.status === 409,
  };
}

/** The refusal as the form shows it: under the footer where its field has no control on screen. */
export function placeRefusal(
  refusal: SaveRefusal,
  onScreen: (field: AgentField) => boolean,
): SaveRefusal {
  return refusal.field !== null && !onScreen(refusal.field) ? { ...refusal, field: null } : refusal;
}
