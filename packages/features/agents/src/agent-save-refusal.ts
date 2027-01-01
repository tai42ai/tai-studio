/**
 * Where the editor shows a refused save: the server's text under the control of the
 * request-body member the refusal names, while that control is on screen, or under the
 * footer — a refusal that names no member, or one whose control is not on screen. A `409` is
 * a conflict: under its member where the body names one, else under the footer with Reload
 * where the form has one.
 */
import {
  type AgentTemplateBody,
  ApiError,
  refusedFieldFromError,
  refusedFieldsFromError,
} from '@tai42/api-client';
import { placeRefusal } from '@tai42/studio-sdk';

export type AgentField =
  | 'name'
  | 'kind'
  | 'instructions'
  | 'environment'
  | 'skills'
  | 'tools'
  | 'sandboxProfile'
  | 'retentionSeconds'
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
  environment: 'environment',
  skills: 'skills',
  tools: 'tools',
  sandbox_profile: 'sandboxProfile',
  retry: null,
  keep_running: null,
  retention_seconds: 'retentionSeconds',
  kind_folders: 'kindFolders',
  kind_settings: 'kindSettings',
  conversions: null,
};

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

/** The request-body members whose editor control is on screen. */
function membersOnScreen(onScreen: (field: AgentField) => boolean): string[] {
  return Object.entries(MEMBER_FIELDS).flatMap(([member, field]) =>
    field !== null && onScreen(field) ? [member] : [],
  );
}

/**
 * The refusal of a save as the form shows it, or `null` while there is none: under its field
 * while `onScreen` holds for it, else under the footer.
 */
export function saveRefusalOf(
  error: unknown,
  onScreen: (field: AgentField) => boolean,
): SaveRefusal | null {
  const placed = placeRefusal(error, refusedMemberOf(error), membersOnScreen(onScreen));
  if (placed === null) return null;
  return {
    message: placed.message,
    field:
      placed.member === null ? null : MEMBER_FIELDS[placed.member as keyof typeof MEMBER_FIELDS],
    conflict: error instanceof ApiError && error.status === 409,
  };
}
