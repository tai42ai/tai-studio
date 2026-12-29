/**
 * What the custom connector dialog sends, pure: a new connector's body, an edit's with the changed
 * fields alone, what is missing before either is sent, and what an edit does to the connections.
 */
import type {
  ConnectorCreateBody,
  ConnectorDefinitionField,
  ConnectorEditBody,
  ConnectorTypeView,
  ShareAudience,
} from '@tai42/api-client';
import type { KeyValueRow } from '@tai42/studio-sdk';

import { CLIENT_ID_REQUIRED, clientBodyOf, clientGiven, clientIdMissing } from './client-fields';
import type { CredentialField, FieldDraft, FilledDraft } from './custom-connector-draft';

/** What a field's value is sent as, the shapes its example comes in. */
type DefinitionValue = NonNullable<ConnectorDefinitionField['example']>;
type CredentialBody = ConnectorCreateBody['credential'];

/** The name a pair goes by: a stored one as it stands, a typed one trimmed. */
function pairName({ key, originalKey }: KeyValueRow): string {
  return key === originalKey ? key : key.trim();
}

/** The rows' values by name: an unnamed row is left out, and the last of a repeated name stands. */
function pairsOf(rows: readonly KeyValueRow[]): Record<string, string> {
  return Object.fromEntries(
    rows.map((row) => [pairName(row), row.value] as const).filter(([name]) => name !== ''),
  );
}

/** The value a field sends; `undefined` where it is left empty. */
function valueOf(field: ConnectorDefinitionField, draft: FieldDraft): DefinitionValue | undefined {
  switch (draft.kind) {
    case 'text': {
      if (field.kind === 'lines') {
        const text = draft.text.replace(/\n+$/, '');
        return text === '' ? undefined : text.split('\n');
      }
      const text = field.kind === 'code' ? draft.text : draft.text.trim();
      return text.trim() === '' ? undefined : text;
    }
    case 'pairs': {
      const pairs = pairsOf(draft.rows);
      return Object.keys(pairs).length === 0 ? undefined : pairs;
    }
    case 'ids':
      return draft.ids.length === 0 ? undefined : [...draft.ids];
  }
}

function fieldValue(
  field: ConnectorDefinitionField,
  { definition }: Pick<FilledDraft, 'definition'>,
): DefinitionValue | undefined {
  const draft = definition[field.field];
  return draft === undefined ? undefined : valueOf(field, draft);
}

function definitionOf(
  type: ConnectorTypeView,
  draft: FilledDraft,
): ConnectorCreateBody['definition'] {
  const definition: ConnectorCreateBody['definition'] = {};
  for (const field of type.definition) {
    const value = fieldValue(field, draft);
    if (value !== undefined) definition[field.field] = value;
  }
  return definition;
}

function credentialFieldsOf(draft: FilledDraft): CredentialField[] {
  return draft.fields.map(({ name, label, secret, required, prefix }) => ({
    name: name.trim(),
    label: label.trim(),
    secret,
    required,
    prefix,
  }));
}

function credentialOf(draft: FilledDraft): CredentialBody {
  switch (draft.kind) {
    case 'none':
      return { kind: 'none' };
    case 'form':
      return { kind: 'form', fields: credentialFieldsOf(draft) };
    case 'oauth':
      return {
        kind: 'oauth',
        ...(clientGiven(draft.client) ? { client: clientBodyOf(draft.client) } : {}),
      };
  }
}

/** A new connector's body; `audience` is whom it is made for, `null` for its maker alone. */
export function createBodyOf(
  type: ConnectorTypeView,
  draft: FilledDraft,
  audience: ShareAudience | null,
): ConnectorCreateBody {
  return {
    name: draft.name.trim(),
    display_name: draft.displayName.trim(),
    description: draft.description.trim(),
    category: draft.category,
    type: type.id,
    definition: definitionOf(type, draft),
    credential: credentialOf(draft),
    ...(draft.sandboxProfile === null ? {} : { sandbox_profile: draft.sandboxProfile }),
    ...(draft.runsAs === '' ? {} : { runs_as: draft.runsAs }),
    ...(draft.sessionLife === '' ? {} : { session_ttl_seconds: Number(draft.sessionLife) }),
    ...(audience === null ? {} : { with: audience }),
  };
}

/** Whether two values of one field are the same, whatever the order of a map's names. */
function sameValue(a: DefinitionValue | undefined, b: DefinitionValue | undefined): boolean {
  const written = (value: DefinitionValue | undefined): string =>
    JSON.stringify(
      typeof value === 'object' && !Array.isArray(value)
        ? Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1))
        : (value ?? null),
    );
  return written(a) === written(b);
}

/** The definition fields `next` changes of `stored`. */
function changedFields(
  type: ConnectorTypeView,
  stored: FilledDraft,
  next: FilledDraft,
): ConnectorDefinitionField[] {
  return type.definition.filter(
    (field) => !sameValue(fieldValue(field, stored), fieldValue(field, next)),
  );
}

/** Whether a person's credential is asked otherwise than before; a client alone changes nothing of it. */
function credentialChanged(stored: FilledDraft, next: FilledDraft): boolean {
  if (stored.kind !== next.kind) return true;
  return (
    next.kind === 'form' &&
    JSON.stringify(credentialFieldsOf(stored)) !== JSON.stringify(credentialFieldsOf(next))
  );
}

/** The body of an edit from `stored` to `next`: a field left as it was is not in it. */
export function editBodyOf(
  type: ConnectorTypeView,
  stored: FilledDraft,
  next: FilledDraft,
): ConnectorEditBody {
  const body: ConnectorEditBody = {};
  if (next.name.trim() !== stored.name) body.name = next.name.trim();
  if (next.displayName.trim() !== stored.displayName) body.display_name = next.displayName.trim();
  if (next.description.trim() !== stored.description) body.description = next.description.trim();
  if (next.category !== stored.category) body.category = next.category;
  if (next.sandboxProfile !== stored.sandboxProfile) body.sandbox_profile = next.sandboxProfile;
  if (next.runsAs !== stored.runsAs) body.runs_as = next.runsAs === '' ? null : next.runsAs;
  if (next.sessionLife !== stored.sessionLife) {
    body.session_ttl_seconds = next.sessionLife === '' ? null : Number(next.sessionLife);
  }
  if (changedFields(type, stored, next).length > 0) body.definition = definitionOf(type, next);
  if (credentialChanged(stored, next) || (next.kind === 'oauth' && clientGiven(next.client))) {
    body.credential = credentialOf(next);
  }
  return body;
}

/** What an edit from `stored` to `next` does beside changing the record. */
export interface EditReach {
  /** It changes what the connections were made for, so they end. */
  readonly endsConnections: boolean;
  readonly renames: boolean;
  /** It starts the server to list its tools again. */
  readonly starts: boolean;
}

export function editReachOf(
  type: ConnectorTypeView,
  stored: FilledDraft,
  next: FilledDraft,
): EditReach {
  const changed = changedFields(type, stored, next);
  return {
    endsConnections:
      changed.some((field) => field.ends_connections) || credentialChanged(stored, next),
    renames: next.name.trim() !== stored.name,
    starts: type.listing === 'write' && changed.some((field) => field.starts),
  };
}

/** The control a definition field's text shows under. */
export function definitionControl(field: string): `definition.${string}` {
  return `definition.${field}`;
}

/** The control a part of a credential row's text shows under. */
export function rowControl(id: number, part: 'name' | 'label'): `row.${string}` {
  return `row.${String(id)}.${part}`;
}

/** A control of the server step, as a text about it is placed. */
export type ServerControl =
  | 'name'
  | 'display_name'
  | 'description'
  | 'category'
  | 'sandbox_profile'
  | 'runs_as'
  | 'session_ttl_seconds'
  | 'credential'
  | 'client_id'
  | 'client_secret'
  | 'token_endpoint_auth_method'
  | `definition.${string}`
  | `row.${string}`;

export type ServerTexts = ReadonlyMap<ServerControl, string>;

/** The required fields left blank, each with what it says. */
export function missingOf(type: ConnectorTypeView, draft: FilledDraft): ServerTexts {
  const missing = new Map<ServerControl, string>();
  const ask = (control: ServerControl, label: string): void => {
    missing.set(control, `${label} is required.`);
  };
  for (const field of type.definition) {
    if (field.required && fieldValue(field, draft) === undefined) {
      ask(definitionControl(field.field), field.label);
    }
  }
  if (draft.displayName.trim() === '') ask('display_name', 'Display name');
  if (draft.name.trim() === '') ask('name', 'Name');
  if (draft.kind === 'form') {
    if (draft.fields.length === 0) {
      missing.set('credential', 'Add a field, or choose another credential.');
    }
    for (const field of draft.fields) {
      if (field.name.trim() === '') ask(rowControl(field.id, 'name'), 'Name');
      if (field.label.trim() === '') ask(rowControl(field.id, 'label'), 'Label');
    }
  }
  if (draft.kind === 'oauth' && clientGiven(draft.client) && clientIdMissing(draft.client)) {
    // The client's own fields say it.
    missing.set('client_id', CLIENT_ID_REQUIRED);
  }
  return missing;
}
