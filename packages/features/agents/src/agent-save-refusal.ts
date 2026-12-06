/**
 * Where the editor shows a refused save: the server's text under the field it names, or
 * under the footer. The field is read from the refusals the template's routes state —
 * the name's, the kind's, an unknown tool, a network tier above the deployment ceiling
 * and the kind's settings. A `409` on a new agent is its name taken, shown under the name;
 * on a saved one it is a conflict, shown under the footer with Reload. A refusal whose
 * field has no control on screen shows under the footer.
 */
import { ApiError } from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';

export type AgentField = 'name' | 'kind' | 'tools' | 'network' | 'kindSettings';

export interface SaveRefusal {
  readonly message: string;
  /** The field the refusal names, or `null` for one shown under the footer. */
  readonly field: AgentField | null;
  readonly conflict: boolean;
}

const FIELD_REFUSALS: readonly (readonly [RegExp, AgentField])[] = [
  [/^invalid agent name /, 'name'],
  [/^kind .+ is not registered$/, 'kind'],
  [/^unknown tool /, 'tools'],
  [/^network .+ is above the deployment ceiling /, 'network'],
  [/^kind_settings is not valid for kind /, 'kindSettings'],
];

/** The refusal of a save; `isNew` for the create of a new agent. */
export function saveRefusalOf(error: unknown, isNew: boolean): SaveRefusal {
  const message = errorMessage(error);
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 409) {
    return isNew
      ? { message, field: 'name', conflict: false }
      : { message, field: null, conflict: true };
  }
  const field =
    status === 400
      ? (FIELD_REFUSALS.find(([pattern]) => pattern.test(message))?.[1] ?? null)
      : null;
  return { message, field, conflict: false };
}

/** The refusal as the form shows it: under the footer where its field has no control on screen. */
export function placeRefusal(
  refusal: SaveRefusal,
  onScreen: (field: AgentField) => boolean,
): SaveRefusal {
  return refusal.field !== null && !onScreen(refusal.field) ? { ...refusal, field: null } : refusal;
}
