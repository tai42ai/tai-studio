/**
 * The dialog's Server step: the type's own fields, what the connector is called, where it runs, how
 * long its connections last and the credential each person gives. It holds no draft: the dialog around it does.
 */
import type { ConnectorsResponse, ConnectorTypeView } from '@tai42/api-client';
import { CheckCircleIcon, XCircleIcon } from '@tai42/studio-sdk';
import { type ReactNode, useRef } from 'react';

import { definitionControl, type ServerTexts } from './custom-connector-body';
import { CredentialPart } from './custom-connector-credential';
import { DefinitionField } from './custom-connector-definition';
import {
  type FilledDraft,
  type ServerDraft,
  signInField,
  signInUrl,
  type StoredConnector,
} from './custom-connector-draft';
import { foundOf, type LookUp, type LookUps } from './custom-connector-look-up';
import { NamesPart } from './custom-connector-names';
import { RunsAsField, SandboxProfileField, SessionLifeField } from './custom-connector-runtime';

const FIELDS_LINE = 'Secrets go in fields: each person gives their own when they connect.';
const VALUES_LINE =
  "Values above are the maker's, the same for everyone, and read by everyone the connector is shared with.";
const VARIABLES_LINE = 'Of a variable they read the name, never its value.';

/** The line holds its place while empty, so an answer moves nothing under the pointer. */
const LOOK_UP_STYLE = { margin: 0, minHeight: '1.4em' } as const;

function LookUpLine({ lookUp }: { readonly lookUp: LookUp | null }): ReactNode {
  let text: ReactNode = null;
  let className = 'tai-status';
  if (lookUp?.status === 'looking') {
    text = 'Looking up the sign-in…';
    className = 'tai-status tai-status-pending';
  } else if (lookUp?.status === 'failed') {
    text = (
      <>
        <XCircleIcon />
        {lookUp.message}
      </>
    );
    className = 'tai-status tai-status-err';
  } else if (lookUp?.status === 'found') {
    const { signIn } = lookUp.found;
    if (signIn === null) {
      text = 'No sign-in published. Connect with a key or no credential.';
      className = 'tai-status tai-status-pending';
    } else {
      text = (
        <>
          <CheckCircleIcon />
          {`Sign-in found at ${signIn.issuer}`}
        </>
      );
      className = 'tai-status tai-status-ok';
    }
  }
  return (
    <p role="status" className={className} style={LOOK_UP_STYLE}>
      {text}
    </p>
  );
}

/** The type's own fields, the look-up's line under the address a sign-in is looked up from. */
function DefinitionPart({
  type,
  draft,
  connectors,
  lookUps,
  texts,
  onChange,
}: {
  readonly type: ConnectorTypeView;
  readonly draft: FilledDraft;
  readonly connectors: ConnectorsResponse['connectors'];
  readonly lookUps: LookUps;
  readonly texts: ServerTexts;
  readonly onChange: (change: Partial<ServerDraft>) => void;
}): ReactNode {
  const looked = signInField(type);
  const url = signInUrl(type, draft);
  const entered = useRef(url);
  return type.definition.map((field) => {
    const held = draft.definition[field.field];
    if (held === undefined) return null;
    const looksUp = field === looked;
    return (
      <div key={field.field} className="tai-stack tai-stack-2">
        <DefinitionField
          field={field}
          draft={held}
          connectors={connectors}
          error={texts.get(definitionControl(field.field))}
          onChange={(next) => {
            onChange({ definition: { ...draft.definition, [field.field]: next } });
          }}
          onEntered={() => {
            if (looksUp) entered.current = url;
          }}
          onLeft={() => {
            if (looksUp && entered.current !== url) lookUps.ask(url);
          }}
        />
        {looksUp ? <LookUpLine lookUp={lookUps.of(url)} /> : null}
      </div>
    );
  });
}

export function ServerStep({
  type,
  draft,
  stored,
  offered,
  lookUps,
  texts,
  submitted,
  onChange,
}: {
  readonly type: ConnectorTypeView;
  readonly draft: FilledDraft;
  /** The connector under edit; `null` for a new one. */
  readonly stored: StoredConnector | null;
  /** The connectors' read: what there is to pick from, and the callback addresses. */
  readonly offered: ConnectorsResponse;
  readonly lookUps: LookUps;
  /** What stands under each control. */
  readonly texts: ServerTexts;
  /** The step was sent as it is, so what is missing says so. */
  readonly submitted: boolean;
  readonly onChange: (change: Partial<ServerDraft>) => void;
}): ReactNode {
  const url = signInUrl(type, draft);
  const lines = [
    ...(type.credential.kinds.includes('form') ? [FIELDS_LINE] : []),
    VALUES_LINE,
    ...(type.definition.some((field) => field.kind === 'variables') ? [VARIABLES_LINE] : []),
  ];
  return (
    <div className="tai-stack">
      <DefinitionPart
        type={type}
        draft={draft}
        connectors={offered.connectors}
        lookUps={lookUps}
        texts={texts}
        onChange={onChange}
      />
      <p className="tai-muted" style={{ margin: 0 }}>
        {lines.join(' ')}
      </p>
      {type.launch === 'sandbox' ? (
        <SandboxProfileField
          value={draft.sandboxProfile}
          error={texts.get('sandbox_profile')}
          onChange={(sandboxProfile) => {
            onChange({ sandboxProfile });
          }}
        />
      ) : null}
      <NamesPart
        draft={draft}
        standingName={stored?.name ?? null}
        categories={offered.categories}
        texts={texts}
        onChange={onChange}
      />
      {type.runs_as === 'optional' ? (
        <RunsAsField
          value={draft.runsAs}
          error={texts.get('runs_as')}
          onChange={(runsAs) => {
            onChange({ runsAs });
          }}
        />
      ) : null}
      <SessionLifeField
        value={draft.sessionLife}
        error={texts.get('session_ttl_seconds')}
        onChange={(sessionLife) => {
          onChange({ sessionLife });
        }}
      />
      <CredentialPart
        type={type}
        draft={draft}
        signIn={foundOf(lookUps.of(url))?.signIn ?? null}
        stored={stored}
        redirectUris={offered.redirect_uris}
        texts={texts}
        submitted={submitted}
        onChange={(change) => {
          if (change.kind === 'oauth') lookUps.ask(url);
          // What is filled of the kind shown stays shown, whatever a look-up answers after.
          onChange({ kind: draft.kind, ...change });
        }}
      />
    </div>
  );
}
