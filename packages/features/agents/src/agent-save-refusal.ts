/**
 * Where the editor shows a refused save: the server's text under the control of the
 * request-body member the refusal body names, or under the footer — a refusal that names
 * no member, or one the editor has no control for. A `409` on a new agent is its name
 * taken, shown under the name; on a saved one it is a conflict, shown under the footer
 * with Reload. A refusal whose field has no control on screen shows under the footer.
 */
import { ApiError, refusedFieldFromError } from '@tai42/api-client';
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

/** The refusal of a save; `isNew` for the create of a new agent. */
export function saveRefusalOf(error: unknown, isNew: boolean): SaveRefusal {
  const message = errorMessage(error);
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 409) {
    return isNew
      ? { message, field: 'name', conflict: false }
      : { message, field: null, conflict: true };
  }
  const member = refusedFieldFromError(error);
  const field = member === null ? null : (MEMBER_FIELDS.get(member) ?? null);
  return { message, field, conflict: false };
}

/** The refusal as the form shows it: under the footer where its field has no control on screen. */
export function placeRefusal(
  refusal: SaveRefusal,
  onScreen: (field: AgentField) => boolean,
): SaveRefusal {
  return refusal.field !== null && !onScreen(refusal.field) ? { ...refusal, field: null } : refusal;
}
