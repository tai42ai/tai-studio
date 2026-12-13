/**
 * Where the editor shows a refused save: the server's text under the control of the
 * request-body member the refusal names, or under the footer — a refusal that names
 * no member, or one the editor has no control for. A `409` is a conflict: under its member
 * where the body names one, else under the footer with Reload where the form has one.
 */
import {
  type AgentTemplateBody,
  ApiError,
  refusedFieldFromError,
  refusedFieldsFromError,
} from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';

export type AgentField =
  | 'name'
  | 'kind'
  | 'instructions'
  | 'skills'
  | 'tools'
  | 'network'
  | 'kindFolders'
  | 'kindSettings';

export interface SaveRefusal {
  readonly message: string;
  /** The field the refusal names, or `null` for one shown under the footer. */
  readonly field: AgentField | null;
  readonly conflict: boolean;
}

/** The editor's control of each request-body member; `null` shows its refusal under the footer. */
const MEMBER_FIELDS: Readonly<Record<keyof AgentTemplateBody | 'name', AgentField | null>> = {
  name: 'name',
  kind: 'kind',
  instructions: 'instructions',
  environment: null,
  skills: 'skills',
  tools: 'tools',
  network: 'network',
  keep_running: null,
  kind_folders: 'kindFolders',
  kind_settings: 'kindSettings',
};

function fieldOfMember(member: string): AgentField | null {
  return Object.hasOwn(MEMBER_FIELDS, member)
    ? MEMBER_FIELDS[member as keyof typeof MEMBER_FIELDS]
    : null;
}

/**
 * The request-body member a refusal names: its `field`, else its first `fields` entry's
 * first location segment.
 */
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
    field: member === null ? null : fieldOfMember(member),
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
