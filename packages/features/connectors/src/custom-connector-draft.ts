/**
 * What the custom connector dialog holds while a maker fills it, pure: the definition's fields by
 * kind, the names, the credential and the choices beside them, seeded from the type's declaration
 * or from the connector as stored. What was never typed is kept as such (`null`), so a name follows
 * what it is made from until the maker writes one.
 */
import type {
  ConnectorCredential,
  ConnectorDefinition,
  ConnectorDefinitionField,
  ConnectorDetail,
  ConnectorDiscovery,
  ConnectorTypeView,
} from '@tai42/api-client';
import type { KeyValueRow } from '@tai42/studio-sdk';

import { type ClientDraft, EMPTY_CLIENT } from './client-fields';

/** A row of an add/remove list, with the id it keeps while others leave. */
export type Rowed<T> = T & { readonly id: number };

/** A definition field as it is filled: one text, name/value rows, or the ids picked, a variable's its name. */
export type FieldDraft =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'pairs'; readonly rows: readonly Rowed<KeyValueRow>[] }
  | { readonly kind: 'ids'; readonly ids: readonly string[] };

export type CredentialKind = ConnectorCredential['kind'];

export type CredentialField = Extract<ConnectorCredential, { kind: 'form' }>['fields'][number];

export interface ServerDraft {
  readonly definition: Readonly<Record<string, FieldDraft>>;
  /** `null` is the deployment's default. */
  readonly sandboxProfile: string | null;
  readonly displayName: string | null;
  readonly name: string | null;
  readonly description: string;
  readonly category: string;
  /** The key it runs as; empty for none. */
  readonly runsAs: string;
  /** The seconds a connection made with it lasts unused, as typed; empty for the installation's value. */
  readonly sessionLife: string;
  /** The credential's kind as the maker picked it; `null` before they do. */
  readonly kind: CredentialKind | null;
  readonly fields: readonly Rowed<CredentialField>[];
  readonly client: ClientDraft;
}

/** The sign-in service of a server, and how a person's sign-in there gets a client. */
export type SignIn = Pick<
  NonNullable<ConnectorDiscovery['sign_in']>,
  'issuer' | 'automatic_client'
>;

const DEFAULT_CATEGORY = 'other';

/** The most characters a connector's name takes. */
export const NAME_LENGTH = 32;

function rowed<T extends object>(rows: readonly T[]): Rowed<T>[] {
  return rows.map((row, id) => ({ ...row, id }));
}

/** `rows` with `row` after them. */
export function withRow<T extends object>(rows: readonly Rowed<T>[], row: T): readonly Rowed<T>[] {
  return [...rows, { ...row, id: Math.max(-1, ...rows.map(({ id }) => id)) + 1 }];
}

export const EMPTY_FIELD: CredentialField = {
  name: '',
  label: '',
  secret: true,
  required: true,
  prefix: '',
};

/** The two headers a key is most often sent as. */
export const BEARER_FIELD: CredentialField = {
  ...EMPTY_FIELD,
  name: 'Authorization',
  prefix: 'Bearer ',
};
export const PLAIN_FIELD: CredentialField = { ...EMPTY_FIELD, name: 'Authorization' };

type StoredValue = ConnectorDefinition[string];

/** The ids a stored list of connectors names, a list of variables' names; a list of lines holds its texts. */
function textsOf(stored: StoredValue | undefined): string[] {
  if (!Array.isArray(stored)) return [];
  return stored.map((each) => {
    if (typeof each === 'string') return each;
    return 'id' in each ? each.id : each.name;
  });
}

function fieldDraftOf(
  field: ConnectorDefinitionField,
  stored: StoredValue | undefined,
): FieldDraft {
  switch (field.kind) {
    case 'url':
    case 'text':
    case 'code':
      return { kind: 'text', text: typeof stored === 'string' ? stored : '' };
    case 'lines':
      return { kind: 'text', text: textsOf(stored).join('\n') };
    case 'pairs': {
      const pairs = typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
      return {
        kind: 'pairs',
        rows: rowed(
          Object.entries(pairs).map(([key, value]) => ({ key, value, originalKey: key })),
        ),
      };
    }
    case 'connectors':
    case 'variables':
      return { kind: 'ids', ids: textsOf(stored) };
  }
}

function definitionDraftOf(
  type: ConnectorTypeView,
  storedOf: (field: ConnectorDefinitionField) => StoredValue | undefined,
): Readonly<Record<string, FieldDraft>> {
  return Object.fromEntries(
    type.definition.map((field) => [field.field, fieldDraftOf(field, storedOf(field))]),
  );
}

/** The parts of a draft that belong to its type: chosen anew with it. */
function typePartsOf(
  type: ConnectorTypeView,
): Pick<ServerDraft, 'definition' | 'sandboxProfile' | 'runsAs' | 'kind' | 'fields' | 'client'> {
  return {
    definition: definitionDraftOf(type, (field) => field.example ?? undefined),
    sandboxProfile: null,
    runsAs: '',
    kind: null,
    fields: rowed([type.credential.prefix ? BEARER_FIELD : EMPTY_FIELD]),
    client: EMPTY_CLIENT,
  };
}

/** A new connector of `type`, each field at its example. */
export function newDraft(type: ConnectorTypeView): ServerDraft {
  return {
    ...typePartsOf(type),
    displayName: null,
    name: null,
    description: '',
    category: DEFAULT_CATEGORY,
    sessionLife: '',
  };
}

/** `draft` made a connector of `type`: what the last type declared goes, the names and the session life stand. */
export function retyped(draft: ServerDraft, type: ConnectorTypeView): ServerDraft {
  return { ...draft, ...typePartsOf(type) };
}

/** A custom connector as its owner reads it: what it was declared with is there. */
export type StoredConnector = ConnectorDetail & {
  readonly source: Extract<ConnectorDetail['source'], { kind: 'custom' }>;
  readonly definition: ConnectorDefinition;
  readonly credential: ConnectorCredential;
};

export function storedDraft(type: ConnectorTypeView, stored: StoredConnector): ServerDraft {
  const { source, credential } = stored;
  return {
    definition: definitionDraftOf(type, (field) => stored.definition[field.field]),
    sandboxProfile: source.sandbox_profile,
    displayName: stored.display_name,
    name: stored.name,
    description: stored.description,
    category: stored.category,
    runsAs: source.runs_as ?? '',
    sessionLife: source.session_ttl_seconds?.toString() ?? '',
    kind: credential.kind,
    fields: credential.kind === 'form' ? rowed(credential.fields) : typePartsOf(type).fields,
    client: EMPTY_CLIENT,
  };
}

/** The definition field a sign-in is looked up from; `null` on a type no person signs in to. */
export function signInField(type: ConnectorTypeView): ConnectorDefinitionField | null {
  if (!type.credential.kinds.includes('oauth')) return null;
  return type.definition.find((field) => field.kind === 'url') ?? null;
}

/** The address the draft holds, as it is sent; empty where its type looks none up. */
export function signInUrl(type: ConnectorTypeView, draft: ServerDraft): string {
  const field = signInField(type);
  const held = field === null ? undefined : draft.definition[field.field];
  return held?.kind === 'text' ? held.text.trim() : '';
}

/** `text` as a connector name: lower-case letters, digits and single underscores, a letter first. */
export function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, NAME_LENGTH)
    .replace(/_+$/, '');
}

/** The kinds a type takes, in the order the dialog offers them. */
export function offeredKinds(type: ConnectorTypeView): CredentialKind[] {
  return (['oauth', 'form', 'none'] as const).filter((kind) =>
    type.credential.kinds.includes(kind),
  );
}

/** The draft with what stands where nothing was typed or picked. */
export interface FilledDraft extends ServerDraft {
  readonly displayName: string;
  readonly name: string;
  readonly kind: CredentialKind;
}

/** What a look-up of the draft's address found, as far as it fills a new connector. */
export interface Found {
  readonly signIn: SignIn | null;
  readonly nameHint: string;
}

export function filled(
  type: ConnectorTypeView,
  draft: ServerDraft,
  found: Found | null,
): FilledDraft {
  const displayName = draft.displayName ?? found?.nameHint ?? '';
  const kinds = offeredKinds(type);
  const signsIn = found?.signIn != null && kinds.includes('oauth');
  const kind =
    draft.kind ?? (signsIn ? 'oauth' : kinds.includes('form') ? 'form' : (kinds[0] ?? 'none'));
  return { ...draft, displayName, name: draft.name ?? slugOf(displayName), kind };
}
