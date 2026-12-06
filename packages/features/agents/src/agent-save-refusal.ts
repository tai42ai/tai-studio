/**
 * Where the editor shows a refused save: the server's text under the field it names, or
 * under the footer. The field is read from the refusals the template's routes state —
 * the name's, the kind's, an unknown tool, a network tier above the deployment ceiling
 * and the kind's settings; a `409` (the name exists) is a conflict, shown under the footer with Reload.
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

export function saveRefusalOf(error: unknown): SaveRefusal {
  const message = errorMessage(error);
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 409) return { message, field: null, conflict: true };
  const field =
    status === 400
      ? (FIELD_REFUSALS.find(([pattern]) => pattern.test(message))?.[1] ?? null)
      : null;
  return { message, field, conflict: false };
}
