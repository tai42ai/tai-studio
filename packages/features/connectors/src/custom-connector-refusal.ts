/**
 * Where a refused create or edit of a custom connector shows, pure: a control of the server step,
 * whom the connector is shared with, the server that did not start, or none of them. Of the
 * `field` a refusal may name, only `runs_as` and `sandbox_profile` are read; for every other, its
 * text decides.
 */
import {
  ApiError,
  type ConnectorDefinitionField,
  type ConnectorTypeView,
  refusedFieldFromError,
} from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';

import { definitionControl, type ServerControl } from './custom-connector-body';
import { type FilledDraft, signInField } from './custom-connector-draft';

export type Refusal =
  | {
      readonly at: 'control';
      readonly control: ServerControl;
      readonly text: string;
      readonly error: unknown;
    }
  | { readonly at: 'sharing'; readonly text: string; readonly error: unknown }
  /** The server did not start: the sentence, and the cause it gave. */
  | {
      readonly at: 'start';
      readonly text: string;
      readonly cause: string;
      readonly error: unknown;
    }
  | { readonly at: 'form'; readonly error: unknown };

const DISCOVERY_FAILED_CODE = 'connector-discovery-failed';

/** How the refusals of a connector's own fields open, once its name is taken off. */
const OWN_FIELDS: readonly (readonly [RegExp, ServerControl])[] = [
  [/^runs_as /, 'runs_as'],
  [/^category /, 'category'],
  [/^display_name /, 'display_name'],
  [/^durations may not exceed /, 'session_ttl_seconds'],
  [/^package /, definitionControl('packages')],
  [/^(credential kind|field|prefix|a way's field keys|a form credential) ?/, 'credential'],
];

/** The members of a save's body that are controls, by the same names. */
const BODY_MEMBERS = [
  'name',
  'display_name',
  'description',
  'category',
  'sandbox_profile',
  'runs_as',
  'session_ttl_seconds',
  'credential',
] as const satisfies readonly ServerControl[];

/** The refusals of a thing the definition names, by the kind of the field that names it. */
const UNUSABLE: readonly (readonly [RegExp, ConnectorDefinitionField['kind']])[] = [
  [/^connector .+ is not yours or does not exist$/, 'connectors'],
  [/^variable .+ (is not yours or does not exist|is disabled)$/, 'variables'],
];

/** How a refusal of the body's own check opens: the path of the value refused, the member first. */
const BODY_REFUSAL = /^invalid connector: ([a-z_]+)[.:]/;

const CLIENT_FIELDS: readonly (readonly [RegExp, ServerControl])[] = [
  [/needs a client secret|takes no client secret/, 'client_secret'],
  [/does not accept the authentication method/, 'token_endpoint_auth_method'],
];

const SHARING = [
  /^sharing with everyone is done signed in/,
  / may not share with everyone$/,
  /^principal .+ does not exist$/,
];

function firstOf(
  places: readonly (readonly [RegExp, ServerControl])[],
  text: string,
): ServerControl | null {
  return places.find(([opens]) => opens.test(text))?.[1] ?? null;
}

/** The field of `type` that names the thing refused; `undefined` where none does. */
function fieldNaming(
  error: unknown,
  text: string,
  type: ConnectorTypeView,
): ConnectorDefinitionField | undefined {
  // The same words with a 404 are about the connector under edit.
  const unusable =
    error instanceof ApiError && error.status === 400
      ? UNUSABLE.find(([says]) => says.test(text))?.[1]
      : undefined;
  return type.definition.find(
    (each) => each.kind === unusable || text.startsWith(`${each.field}: `),
  );
}

/** The control a refusal of the connector `name` of `type` is about; `null` for none shown. */
function controlOf(
  error: unknown,
  text: string,
  type: ConnectorTypeView,
  name: string,
): ServerControl | null {
  const member = refusedFieldFromError(error);
  if (member === 'runs_as' || member === 'sandbox_profile') return member;
  const url = signInField(type);
  if (url !== null && error instanceof ApiError && error.code === DISCOVERY_FAILED_CODE) {
    return definitionControl(url.field);
  }
  const checked = BODY_REFUSAL.exec(text);
  if (checked !== null) return BODY_MEMBERS.find((each) => each === checked[1]) ?? null;
  const named = fieldNaming(error, text, type);
  if (named !== undefined) return definitionControl(named.field);
  if (text.startsWith(`${name} is taken by `) || / cannot be renamed\b/.test(text)) return 'name';
  if (text.startsWith('connector name ')) return 'name';
  const opening = `connector ${name}: `;
  if (text.startsWith(opening)) {
    const rest = text.slice(opening.length);
    const field = type.definition.find((each) => rest.startsWith(`${each.field} `));
    return field === undefined ? firstOf(OWN_FIELDS, rest) : definitionControl(field.field);
  }
  return firstOf(CLIENT_FIELDS, text);
}

/** The place of the refusal `error` of a save of `type` under `names`. */
export function placedRefusal(
  error: unknown,
  type: ConnectorTypeView,
  { name, displayName }: Pick<FilledDraft, 'name' | 'displayName'>,
): Refusal {
  const text = errorMessage(error);
  const notStarted = `${displayName.trim()} did not start:`;
  if (text.startsWith(notStarted)) {
    return { at: 'start', text: notStarted, cause: text.slice(notStarted.length).trim(), error };
  }
  if (SHARING.some((opens) => opens.test(text))) return { at: 'sharing', text, error };
  const control = controlOf(error, text, type, name.trim());
  return control === null ? { at: 'form', error } : { at: 'control', control, text, error };
}

/** Whether the server step draws `control` for `draft`: a text about one it does not is said beside it. */
export function drawsControl(
  control: ServerControl,
  type: ConnectorTypeView,
  draft: FilledDraft,
): boolean {
  switch (control) {
    case 'sandbox_profile':
      return type.launch === 'sandbox';
    case 'runs_as':
      return type.runs_as === 'optional';
    case 'client_id':
    case 'client_secret':
    case 'token_endpoint_auth_method':
      return draft.kind === 'oauth';
    default:
      return true;
  }
}
