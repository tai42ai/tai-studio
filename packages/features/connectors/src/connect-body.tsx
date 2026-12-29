/**
 * The connect dialog's body: the ways' chooser, where the connector declares several, then the
 * chosen way's body by its kind — where an `oauth` way signs in, a `form` way's fields, what a
 * `none` way does, an `external` way's fields and where it is finished — its connector's own
 * line, and the buttons with the flow's refusal under them. While the popup is open, one line
 * and a Cancel stand in the way's place. Shared by the connect / reconnect dialog and the
 * Connect step of Install and connect.
 */
import type { ConnectorFieldView, ConnectorWayView, ListedConnector } from '@tai42/api-client';
import { Button, Field, RadioGroup, RevealInput, TextInput, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ConnectionWords } from './connection-words';
import type { PendingAct } from './finish-flow';
import { ConnectorRefusalNotice, Notice } from './notice';
import { OAUTH_WRITE, type OAuthNotice } from './oauth';
import { type ConnectFlowEnds, type ConnectSubject, useConnectFlow } from './use-connect-flow';

type Flow = ReturnType<typeof useConnectFlow>;

/** A field's input, after the prefix the server puts before its value. */
function FieldInput({
  way,
  field,
  value,
  onChange,
}: {
  readonly way: ConnectorWayView;
  readonly field: ConnectorFieldView;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const input = field.secret ? (
    <RevealInput idPrefix={`connect-${way.id}-${field.key}`} value={value} onChange={onChange} />
  ) : (
    <TextInput
      value={value}
      autoComplete="off"
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
  if (field.prefix === '') return input;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}>
      <span className="tai-mono">{field.prefix}</span>
      <div style={{ flex: 1 }}>{input}</div>
    </div>
  );
}

function WayFields({
  way,
  flow,
}: {
  readonly way: ConnectorWayView;
  readonly flow: Flow;
}): ReactNode {
  return way.fields.map((field) => {
    const value = flow.values[field.key] ?? '';
    const missing =
      flow.submitted && field.required && value.trim() === ''
        ? `${field.label} is required.`
        : undefined;
    const refused = flow.fieldRefusal?.key === field.key ? flow.fieldRefusal.text : undefined;
    return (
      <Field
        key={`${way.id}:${field.key}`}
        label={field.required ? field.label : `${field.label} (optional)`}
        error={missing ?? refused}
      >
        <FieldInput
          way={way}
          field={field}
          value={value}
          onChange={(next) => {
            flow.setValue(field.key, next);
          }}
        />
      </Field>
    );
  });
}

/** What connecting by `way` does, said above the button; a `form` way's fields say it themselves. */
function wayLineOf(way: ConnectorWayView, connector: ListedConnector): string | null {
  const { display_name: service, noun, sub_services: subServices } = connector;
  switch (way.kind) {
    case 'oauth':
      return `You will sign in at ${way.issuer ?? `${service}'s sign-in service`} in a new window.`;
    case 'form':
      return null;
    case 'none':
      return subServices.length > 0
        ? `${service} takes no credential. Connecting lets your agents use its tools.`
        : `Connecting makes ${service} yours to use.`;
    case 'external':
      return `Continue to ${service} and finish there. The ${noun.one} connects when ${service} confirms it.`;
  }
}

/** The button of `way`: a sign-in's and an external way's say where they go on, any other's is `submit`. */
function submitLabelOf(way: ConnectorWayView, service: string, submit: string): string {
  switch (way.kind) {
    case 'oauth':
      return 'Continue';
    case 'external':
      return `Continue to ${service}`;
    case 'form':
    case 'none':
      return submit;
  }
}

/** The chooser and the chosen way's body. */
function WayBody({
  connector,
  way,
  chooser,
  connectLine,
  flow,
}: {
  readonly connector: ListedConnector;
  readonly way: ConnectorWayView;
  readonly chooser: string;
  readonly connectLine: string | null;
  readonly flow: Flow;
}): ReactNode {
  const line = wayLineOf(way, connector);
  return (
    <>
      {connector.ways.length > 1 ? (
        <RadioGroup
          label={chooser}
          options={connector.ways.map((candidate) => ({
            value: candidate.id,
            label: candidate.label,
          }))}
          value={flow.wayId}
          onValueChange={flow.chooseWay}
          disabled={flow.pending}
        />
      ) : null}
      <WayFields way={way} flow={flow} />
      {line !== null ? <p style={{ margin: 0 }}>{line}</p> : null}
      {connectLine !== null ? <p style={{ margin: 0 }}>{connectLine}</p> : null}
    </>
  );
}

/** How the flow last ended without a connection: the server's refusal, or the sign-in's end. */
function FlowOutcome({
  flow,
  failed,
}: {
  readonly flow: Flow;
  readonly failed: string;
}): ReactNode {
  return (
    <>
      {flow.refusal !== null ? (
        <ConnectorRefusalNotice refusal={flow.refusal} />
      ) : flow.failure !== null ? (
        <WriteFailure error={flow.failure} scope={failed} />
      ) : null}
      {flow.oauthNotice !== null ? (
        <Notice notice={flow.oauthNotice} onDismiss={flow.clearOAuthNotice} scope={OAUTH_WRITE} />
      ) : null}
    </>
  );
}

export function ConnectBody({
  subject,
  words,
  connectLine,
  ask,
  pendingAct = null,
  settled = null,
  ends,
  cancelLabel = 'Cancel',
  onCancel,
}: {
  readonly subject: ConnectSubject;
  /** The words of the subject's connector. */
  readonly words: ConnectionWords;
  /** What the connector's own declaration says to a person connecting it; `null` for none. */
  readonly connectLine: string | null;
  /** The session's connect ask the flow completes, from the connect page's `?ask=`. */
  readonly ask: string | null;
  /** What the flow still owes once the connection is made; a blocked popup's redirect carries it. */
  readonly pendingAct?: PendingAct | null;
  /**
   * The outcome of this subject's sign-in where it settled before the body mounted (a
   * blocked popup's redirect, back on its return), read once.
   */
  readonly settled?: OAuthNotice | null;
  readonly ends: ConnectFlowEnds;
  /** What leaving without a connection reads; the wait for a popup is always cancelled. */
  readonly cancelLabel?: string;
  readonly onCancel: () => void;
}): ReactNode {
  const flow = useConnectFlow(subject, ask, ends, pendingAct, settled);
  const { connector } = subject;
  const { submit, submitting, failed } = words[subject.mode];
  const { way, waiting } = flow;
  if (way === undefined) return null;

  return (
    <div className="tai-stack">
      {waiting ? (
        <p role="status" style={{ margin: 0 }}>{`Waiting for ${connector.display_name}…`}</p>
      ) : (
        <WayBody
          connector={connector}
          way={way}
          chooser={words.chooser}
          connectLine={connectLine}
          flow={flow}
        />
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={waiting ? flow.cancelWait : onCancel}>
          {waiting ? 'Cancel' : cancelLabel}
        </Button>
        {waiting ? null : (
          <Button
            variant="primary"
            onClick={flow.submit}
            pending={flow.pending}
            pendingLabel={submitting}
          >
            {submitLabelOf(way, connector.display_name, submit)}
          </Button>
        )}
      </div>
      <FlowOutcome flow={flow} failed={failed} />
    </div>
  );
}
