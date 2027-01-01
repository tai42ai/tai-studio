/**
 * The Credential part of the server step: which kind each person gives to connect, and that kind's
 * own part — whose sign-in it is and the client it signs in with, or the fields they fill.
 */
import type { ConnectorTypeView } from '@tai42/api-client';
import {
  Button,
  Checkbox,
  Field,
  RadioGroup,
  TextInput,
  useFocusAfterRemove,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { RedirectUris } from './client-credentials-dialog';
import { ClientFields, clientGiven } from './client-fields';
import { rowControl, type ServerTexts } from './custom-connector-body';
import {
  BEARER_FIELD,
  type CredentialField,
  type CredentialKind,
  EMPTY_FIELD,
  type FilledDraft,
  offeredKinds,
  PLAIN_FIELD,
  type Rowed,
  type SignIn,
  type StoredConnector,
  withRow,
} from './custom-connector-draft';

const KIND_LABEL: Record<CredentialKind, string> = {
  oauth: 'Sign in (OAuth)',
  form: 'Fields',
  none: 'No credential',
};

const CLIENT_TEXT: Record<SignIn['automatic_client'], string> = {
  dynamic: 'Automatic registration',
  document: "The platform's client document",
  none: 'Your client credentials',
};

type StoredClient = StoredConnector['credential']['client'];

/** The parts of a draft a credential is made of. */
type CredentialChange = Partial<Pick<FilledDraft, 'kind' | 'fields' | 'client'>>;

function SignInPart({
  draft,
  signIn,
  storedClient,
  storedIssuer,
  redirectUris,
  texts,
  submitted,
  onChange,
}: {
  readonly draft: FilledDraft;
  readonly signIn: SignIn | null;
  readonly storedClient: StoredClient;
  /** The sign-in service the stored client is of. */
  readonly storedIssuer: string | null;
  readonly redirectUris: readonly string[];
  readonly texts: ServerTexts;
  readonly submitted: boolean;
  readonly onChange: (change: CredentialChange) => void;
}): ReactNode {
  const ownClient =
    clientGiven(draft.client) || (storedClient !== null && signIn?.issuer === storedIssuer);
  return (
    <>
      {signIn !== null ? (
        <p style={{ margin: 0 }}>
          {`People sign in at ${signIn.issuer}. ${CLIENT_TEXT[ownClient ? 'none' : signIn.automatic_client]}`}
        </p>
      ) : null}
      {storedClient !== null ? (
        <p style={{ margin: 0 }}>
          {`Client ${storedClient.client_id} · Authentication: ${storedClient.token_endpoint_auth_method}. Fill the fields below to replace it; left empty, they leave it.`}
        </p>
      ) : null}
      <ClientFields
        draft={draft.client}
        onChange={(client) => {
          onChange({ client });
        }}
        refusals={{
          method: texts.get('token_endpoint_auth_method'),
          secret: texts.get('client_secret'),
        }}
        optional
        submitted={submitted}
        disabled={false}
      />
      <RedirectUris uris={redirectUris} />
    </>
  );
}

function FieldRow({
  row,
  place,
  prefixed,
  texts,
  onChange,
  remove,
}: {
  readonly row: Rowed<CredentialField>;
  readonly place: number;
  readonly prefixed: boolean;
  readonly texts: ServerTexts;
  readonly onChange: (part: Partial<CredentialField>) => void;
  /** The row's Remove. */
  readonly remove: ReactNode;
}): ReactNode {
  const text = (part: 'name' | 'prefix' | 'label', label: string): ReactNode => {
    const error = part === 'prefix' ? undefined : texts.get(rowControl(row.id, part));
    return (
      <Field label={label} style={{ flex: '1 1 8rem' }} error={error}>
        <TextInput
          value={row[part]}
          autoComplete="off"
          spellCheck={part === 'label'}
          onChange={(event) => {
            onChange({ [part]: event.target.value });
          }}
        />
      </Field>
    );
  };
  return (
    <div role="group" aria-label={`Field ${String(place)}`} className="tai-stack tai-stack-2">
      <div className="tai-row" style={{ alignItems: 'flex-start' }}>
        {text('name', 'Name')}
        {prefixed ? text('prefix', 'Prefix') : null}
        {text('label', 'Label')}
      </div>
      <div className="tai-row">
        <Checkbox
          label="Secret"
          checked={row.secret}
          onCheckedChange={(secret) => {
            onChange({ secret });
          }}
        />
        <Checkbox
          label="Required"
          checked={row.required}
          onCheckedChange={(required) => {
            onChange({ required });
          }}
        />
        {remove}
      </div>
    </div>
  );
}

function FieldsPart({
  draft,
  prefixed,
  texts,
  onChange,
}: {
  readonly draft: FilledDraft;
  readonly prefixed: boolean;
  readonly texts: ServerTexts;
  readonly onChange: (change: CredentialChange) => void;
}): ReactNode {
  const { fields } = draft;
  const { addRef, removeRef, removed } = useFocusAfterRemove(fields.map(({ id }) => id));
  const change = (next: FilledDraft['fields']): void => {
    onChange({ fields: next });
  };
  const add = (field: CredentialField): void => {
    change(withRow(fields, field));
  };
  return (
    <div className="tai-stack tai-stack-3">
      {fields.map((row, index) => (
        <FieldRow
          key={row.id}
          row={row}
          place={index + 1}
          prefixed={prefixed}
          texts={texts}
          onChange={(part) => {
            change(fields.map((each) => (each.id === row.id ? { ...each, ...part } : each)));
          }}
          remove={
            <Button
              ref={removeRef(row.id)}
              type="button"
              aria-label={`Remove field ${String(index + 1)}`}
              onClick={() => {
                removed(index);
                change(fields.filter(({ id }) => id !== row.id));
              }}
            >
              Remove
            </Button>
          }
        />
      ))}
      <div className="tai-row">
        <Button
          ref={addRef}
          type="button"
          onClick={() => {
            add(EMPTY_FIELD);
          }}
        >
          Add field
        </Button>
        {prefixed ? (
          <>
            <Button
              type="button"
              onClick={() => {
                add(BEARER_FIELD);
              }}
            >
              {'Authorization: Bearer <value>'}
            </Button>
            <Button
              type="button"
              onClick={() => {
                add(PLAIN_FIELD);
              }}
            >
              {'Authorization: <value>'}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function CredentialPart({
  type,
  draft,
  signIn,
  stored,
  redirectUris,
  texts,
  submitted,
  onChange,
}: {
  readonly type: ConnectorTypeView;
  readonly draft: FilledDraft;
  /** The sign-in a save would store for the address the draft holds; `null` where none is known. */
  readonly signIn: SignIn | null;
  /** The connector under edit; `null` for a new one. */
  readonly stored: StoredConnector | null;
  readonly redirectUris: readonly string[];
  readonly texts: ServerTexts;
  readonly submitted: boolean;
  readonly onChange: (change: CredentialChange) => void;
}): ReactNode {
  const error = texts.get('credential');
  const credential = stored?.credential ?? null;
  return (
    <Field group label="Credential" error={error}>
      <div className="tai-stack">
        <RadioGroup
          aria-label="Credential"
          value={draft.kind}
          onValueChange={(value) => {
            const kind = offeredKinds(type).find((each) => each === value);
            if (kind !== undefined) onChange({ kind });
          }}
          options={offeredKinds(type).map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))}
        />
        {draft.kind === 'oauth' ? (
          <SignInPart
            draft={draft}
            signIn={signIn}
            storedClient={credential?.client ?? null}
            storedIssuer={credential?.kind === 'oauth' ? credential.issuer : null}
            redirectUris={redirectUris}
            texts={texts}
            submitted={submitted}
            onChange={onChange}
          />
        ) : null}
        {draft.kind === 'form' ? (
          <FieldsPart
            draft={draft}
            prefixed={type.credential.prefix}
            texts={texts}
            onChange={onChange}
          />
        ) : null}
      </div>
    </Field>
  );
}
