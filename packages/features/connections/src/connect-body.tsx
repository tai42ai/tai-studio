/**
 * The connect dialog's body: the ways' chooser, where the connector declares several,
 * then the chosen way's body — an `oauth` way's "Continue to <service>", or a `form`
 * way's fields (a secret one masked, with a reveal toggle) and its submit — and the
 * flow's refusal inline. Shared by the connect / reconnect dialog and the Connect step
 * of Install and connect.
 */
import type { ConnectorWayView } from '@tai42/api-client';
import {
  Button,
  Field,
  RadioGroup,
  RevealInput,
  Spinner,
  TextInput,
  WriteFailure,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { FlowAnswer } from './connect-outcome';
import type { PendingAct } from './finish-flow';
import { ConnectorRefusalNotice, Notice } from './notice';
import { OAUTH_WRITE, type OAuthNotice } from './oauth';
import { type ConnectSubject, useConnectFlow } from './use-connect-flow';

export const CHOOSER_LABEL = 'How do you want to connect?';

function FormFields({
  way,
  values,
  submitted,
  onChange,
}: {
  readonly way: ConnectorWayView;
  readonly values: Readonly<Record<string, string>>;
  readonly submitted: boolean;
  readonly onChange: (key: string, value: string) => void;
}): ReactNode {
  return (
    <>
      {way.fields.map((field) => {
        const value = values[field.key] ?? '';
        const error =
          submitted && field.required && value.trim() === ''
            ? `${field.label} is required.`
            : undefined;
        return (
          <Field
            key={`${way.id}:${field.key}`}
            label={field.required ? `${field.label} *` : field.label}
            error={error}
          >
            {field.secret ? (
              <RevealInput
                idPrefix={`connect-${way.id}-${field.key}`}
                value={value}
                onChange={(next) => {
                  onChange(field.key, next);
                }}
              />
            ) : (
              <TextInput
                value={value}
                autoComplete="off"
                onChange={(event) => {
                  onChange(field.key, event.target.value);
                }}
              />
            )}
          </Field>
        );
      })}
    </>
  );
}

/** The chosen way's submit: an `oauth` way's "Continue to <service>", a `form` way's Connect or Reconnect. */
function SubmitButton({
  way,
  service,
  reconnecting,
  pending,
  onSubmit,
}: {
  readonly way: ConnectorWayView;
  readonly service: string;
  readonly reconnecting: boolean;
  readonly pending: boolean;
  readonly onSubmit: () => void;
}): ReactNode {
  if (way.kind === 'oauth') {
    return (
      <Button variant="primary" onClick={onSubmit} disabled={pending}>
        {pending ? <Spinner label="Signing in" /> : null}
        {`Continue to ${service}`}
      </Button>
    );
  }
  const idle = reconnecting ? 'Reconnect' : 'Connect';
  const busy = reconnecting ? 'Reconnecting…' : 'Connecting…';
  return (
    <Button variant="primary" onClick={onSubmit} disabled={pending}>
      {pending ? busy : idle}
    </Button>
  );
}

export function ConnectBody({
  subject,
  ask,
  pendingAct = null,
  finishing = false,
  settled = null,
  onConnected,
  onNotConnected,
  onCancel,
}: {
  readonly subject: ConnectSubject;
  /** The session's connect ask the flow completes, from the connect page's `?ask=`. */
  readonly ask: string | null;
  /** What the flow still owes once the connection is made; a blocked popup's redirect carries it. */
  readonly pendingAct?: PendingAct | null;
  /** Whether the act the flow owes is running: the submit holds meanwhile. */
  readonly finishing?: boolean;
  /**
   * The outcome of this subject's sign-in where it settled before the body mounted (a
   * blocked popup's redirect, back on its return), read once.
   */
  readonly settled?: OAuthNotice | null;
  readonly onConnected: (answer: FlowAnswer) => void;
  /** A sign-in that ended without a connection, whatever became of this body. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const flow = useConnectFlow(subject, ask, onConnected, onNotConnected, pendingAct, settled);
  const { connector } = subject;
  const reconnecting = subject.mode === 'reconnect';
  const pending = flow.pending || finishing;
  const { way } = flow;
  if (way === undefined) return null;

  return (
    <div className="tai-stack">
      {connector.ways.length > 1 ? (
        <RadioGroup
          label={CHOOSER_LABEL}
          options={connector.ways.map((candidate) => ({
            value: candidate.id,
            label: candidate.label,
          }))}
          value={flow.wayId}
          onValueChange={flow.chooseWay}
          disabled={pending}
        />
      ) : null}
      {way.kind === 'form' ? (
        <FormFields
          way={way}
          values={flow.values}
          submitted={flow.submitted}
          onChange={flow.setValue}
        />
      ) : null}
      {flow.refusal !== null ? (
        <ConnectorRefusalNotice refusal={flow.refusal} />
      ) : flow.failure !== null ? (
        <WriteFailure error={flow.failure} scope={reconnecting ? 'reconnect' : 'connect'} />
      ) : null}
      {flow.oauthNotice !== null ? (
        <Notice notice={flow.oauthNotice} onDismiss={flow.clearOAuthNotice} scope={OAUTH_WRITE} />
      ) : null}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={onCancel}>Cancel</Button>
        <SubmitButton
          way={way}
          service={connector.display_name}
          reconnecting={reconnecting}
          pending={pending}
          onSubmit={flow.submit}
        />
      </div>
    </div>
  );
}
