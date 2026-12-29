/**
 * The fields of a client registered by hand at a sign-in service: its ID, its authentication
 * method and its secret, and the body they send. They start empty and automatic, whatever is
 * stored; the secret lives in the state of the form holding the draft alone.
 */
import { Field, RadioGroup, RevealInput, TextInput } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

const METHODS = ['client_secret_basic', 'client_secret_post', 'none'] as const;
const AUTOMATIC = 'automatic';

/** A client as its fields hold it; a `null` method is the automatic one. */
export interface ClientDraft {
  readonly clientId: string;
  readonly method: (typeof METHODS)[number] | null;
  readonly secret: string;
}

export const EMPTY_CLIENT: ClientDraft = { clientId: '', method: null, secret: '' };

/** The server's refusals of a client, each under its field. */
export interface ClientRefusals {
  readonly method?: string | undefined;
  readonly secret?: string | undefined;
}

/** Whether the fields hold a client to send: empty and automatic is none. */
export function clientGiven({ clientId, method, secret }: ClientDraft): boolean {
  return clientId.trim() !== '' || method !== null || secret !== '';
}

/** What a client whose ID is missing says. */
export const CLIENT_ID_REQUIRED = 'A client ID is required.';

export function clientIdMissing({ clientId }: ClientDraft): boolean {
  return clientId.trim() === '';
}

/** A client as a body sends it. */
export interface ClientBody {
  readonly client_id: string;
  readonly client_secret?: string;
  readonly token_endpoint_auth_method?: (typeof METHODS)[number];
}

/** The members `draft` sends: an automatic method and an empty secret are left out. */
export function clientBodyOf({ clientId, method, secret }: ClientDraft): ClientBody {
  return {
    client_id: clientId.trim(),
    ...(method === null ? {} : { token_endpoint_auth_method: method }),
    ...(secret === '' ? {} : { client_secret: secret }),
  };
}

export function ClientFields({
  draft,
  onChange,
  refusals,
  optional = false,
  submitted = false,
  disabled,
}: {
  readonly draft: ClientDraft;
  readonly onChange: (draft: ClientDraft) => void;
  readonly refusals: ClientRefusals;
  /** The form is whole without a client: its ID is asked for only once another field holds a value. */
  readonly optional?: boolean;
  /** The form was sent: a missing ID says so whether or not its field was left. */
  readonly submitted?: boolean;
  readonly disabled: boolean;
}): ReactNode {
  const [idLeft, setIdLeft] = useState(false);
  const idAsked = (idLeft || submitted) && (!optional || clientGiven(draft));
  return (
    <>
      <Field
        label="Client ID"
        error={idAsked && clientIdMissing(draft) ? CLIENT_ID_REQUIRED : undefined}
      >
        <TextInput
          value={draft.clientId}
          onChange={(event) => {
            onChange({ ...draft, clientId: event.target.value });
          }}
          onBlur={() => {
            setIdLeft(true);
          }}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
        />
      </Field>
      <Field group label="Authentication method" error={refusals.method}>
        <RadioGroup
          aria-label="Authentication method"
          options={[
            { value: AUTOMATIC, label: 'Automatic' },
            ...METHODS.map((method) => ({ value: method, label: method })),
          ]}
          value={draft.method ?? AUTOMATIC}
          onValueChange={(value) => {
            onChange({ ...draft, method: METHODS.find((method) => method === value) ?? null });
          }}
          disabled={disabled}
        />
      </Field>
      <Field
        label="Client secret"
        description="Leave empty for a client without a secret."
        error={refusals.secret}
      >
        <RevealInput
          idPrefix="client-secret"
          value={draft.secret}
          onChange={(secret) => {
            onChange({ ...draft, secret });
          }}
          disabled={disabled}
        />
      </Field>
    </>
  );
}
