/**
 * The connect or reconnect of one connector: the way chosen, each way's typed values
 * (kept while the dialog is open, whichever way is shown), and the flow — the start or
 * the reconnect call, then, for an `oauth` way, the sign-in popup. The way is sent as
 * the body's `way` only for a connector that declares several. A finished flow hands its
 * answer, the ask its call named among it, to `onConnected`, a call the server refused its
 * refusal to `onConnectFailed`, and a sign-in that ends without a connection its notice to
 * `onNotConnected`, whatever became of the dialog; a sign-in starts only while the dialog
 * that asked for it is open.
 */
import type {
  ConnectionView,
  ConnectorView,
  ConnectorWayView,
  ConnectWayArgs,
  StartConnectResult,
} from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import type { FlowAnswer } from './connect-outcome';
import type { PendingAct } from './finish-flow';
import { readConnectorRefusal } from './notice';
import { type OAuthNotice, useOAuthPopup } from './oauth';
import { refreshConnection } from './refresh-connection';

/** What the flow connects: a new connection of a connector, or a reconnect of one of its records. */
export type ConnectSubject =
  | { readonly mode: 'connect'; readonly connector: ConnectorView }
  | {
      readonly mode: 'reconnect';
      readonly connector: ConnectorView;
      readonly connection: ConnectionView;
    };

/** A connect or a reconnect the server refused: the subject it named, and how. */
export interface ConnectRefusal {
  readonly subject: ConnectSubject;
  readonly error: unknown;
}

/** How a subject's flow ends, told whatever became of the view that started it. */
export interface ConnectFlowEnds {
  readonly onConnected: (answer: FlowAnswer) => void;
  /** The server refused the connect or the reconnect. */
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  /** A sign-in ended without a connection. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
}

/** The way a subject's dialog opens on: a reconnect's own way, else the connector's first. */
export function initialWayOf(subject: ConnectSubject): string {
  if (subject.mode === 'reconnect') return subject.connection.way;
  return subject.connector.ways[0]?.id ?? '';
}

/** The required fields of `way` left blank in `values`. */
export function missingFieldsOf(
  way: ConnectorWayView,
  values: Readonly<Record<string, string>>,
): string[] {
  return way.fields
    .filter((field) => field.required && (values[field.key] ?? '').trim() === '')
    .map((field) => field.key);
}

/** The body the flow sends for `way`: its filled fields, the way where the connector declares several, the ask. */
export function connectArgsOf(
  connector: ConnectorView,
  way: ConnectorWayView,
  values: Readonly<Record<string, string>>,
  ask: string | null,
): ConnectWayArgs {
  const fields: Record<string, string> = {};
  for (const field of way.fields) {
    const value = values[field.key] ?? '';
    if (value !== '') fields[field.key] = value;
  }
  return {
    ...(connector.ways.length > 1 ? { way: way.id } : {}),
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(ask !== null ? { ask } : {}),
  };
}

function isAuthorize(
  result: StartConnectResult,
): result is Extract<StartConnectResult, { authorize_url: string }> {
  return 'authorize_url' in result;
}

export function useConnectFlow(
  subject: ConnectSubject,
  ask: string | null,
  { onConnected, onConnectFailed, onNotConnected }: ConnectFlowEnds,
  pendingAct: PendingAct | null,
  settled: OAuthNotice | null,
) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { connector } = subject;
  const [wayId, setWayId] = useState(() => initialWayOf(subject));
  const [values, setValues] = useState<Readonly<Record<string, Record<string, string>>>>({});
  const [submitted, setSubmitted] = useState(false);

  const oauth = useOAuthPopup({
    // The popup's completion answers the call submit started; this closure holds that call's ask.
    onSuccess: (made) => {
      onConnected({ ...made, ask });
    },
    onFailure: onNotConnected,
    settled,
  });

  const flow = useMutation({
    mutationFn: (args: ConnectWayArgs) =>
      subject.mode === 'connect'
        ? api.startConnect({ connector_id: connector.id, ...args })
        : api.reconnectConnection(subject.connection.connection_id, args),
    onSuccess: (result, args) => {
      if (isAuthorize(result)) return;
      refreshConnection(queryClient, result.connection_id);
      onConnected({
        connectionId: result.connection_id,
        askHeld: result.ask_held,
        askClosed: result.ask_closed,
        ask: args.ask ?? null,
      });
    },
    onError: (error) => {
      onConnectFailed({ subject, error });
    },
  });

  const way = connector.ways.find((candidate) => candidate.id === wayId) ?? connector.ways[0];
  const wayValues = useMemo(() => values[wayId] ?? {}, [values, wayId]);

  const setValue = useCallback(
    (key: string, value: string) => {
      setValues((prev) => ({ ...prev, [wayId]: { ...(prev[wayId] ?? {}), [key]: value } }));
    },
    [wayId],
  );

  const chooseWay = useCallback((id: string) => {
    setWayId(id);
    setSubmitted(false);
  }, []);

  const submit = useCallback(() => {
    // A submit starts with no verdict of an earlier save.
    flow.reset();
    if (way === undefined) return;
    setSubmitted(true);
    if (missingFieldsOf(way, wayValues).length > 0) return;
    oauth.clearNotice();
    flow.mutate(connectArgsOf(connector, way, wayValues, ask), {
      onSuccess: (result) => {
        if (isAuthorize(result))
          oauth.start(result.authorize_url, { connector: connector.id, ask, pendingAct });
      },
    });
  }, [way, wayValues, oauth, flow, connector, ask, pendingAct]);

  const refusal = readConnectorRefusal(flow.error);
  return {
    way,
    wayId,
    chooseWay,
    values: wayValues,
    setValue,
    submitted,
    submit,
    refusal,
    failure: refusal === null ? flow.error : null,
    oauthNotice: oauth.notice,
    clearOAuthNotice: oauth.clearNotice,
    pending: flow.isPending || oauth.pending,
  };
}
