/**
 * The connect or reconnect of one connector: the way chosen, each way's values, a record's
 * plain ones filled in (kept while the dialog is open, whichever way is shown), and the
 * flow — the start or the reconnect call, then, for an `oauth` or an `external` way, the
 * popup. A finished flow hands its answer to `onConnected`, a call the server refused its
 * refusal to `onConnectFailed`, and a sign-in that ends without a connection its notice to
 * `onNotConnected`, whatever became of the dialog; a sign-in starts only while the dialog
 * that asked for it is open.
 */
import type {
  ConnectionView,
  ConnectorWayView,
  ConnectWayArgs,
  ListedConnector,
  StartConnectResult,
} from '@tai42/api-client';
import { refusedFieldFromError } from '@tai42/api-client';
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { connectionMadeOf, type FlowAnswer } from './connect-outcome';
import type { PendingAct } from './finish-flow';
import { readConnectorRefusal } from './notice';
import { type OAuthNotice, useOAuthPopup } from './oauth';
import { refreshConnection } from './refresh-connection';

/** What the flow connects: a new connection of a connector, or a reconnect of one of its records. */
export type ConnectSubject =
  | { readonly mode: 'connect'; readonly connector: ListedConnector }
  | {
      readonly mode: 'reconnect';
      readonly connector: ListedConnector;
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

/** Each way's values a subject's dialog opens on: of a reconnect's own way, its record's plain ones. */
function initialValuesOf(
  subject: ConnectSubject,
): Readonly<Record<string, Readonly<Record<string, string>>>> {
  if (subject.mode !== 'reconnect' || subject.connection.values === null) return {};
  return { [subject.connection.way]: subject.connection.values };
}

/** The server's refusal of one field of `way`; `null` where `error` names none of them. */
function fieldRefusalOf(
  way: ConnectorWayView | undefined,
  error: unknown,
): { readonly key: string; readonly text: string } | null {
  const refused = refusedFieldFromError(error);
  const field = way?.fields.find(({ key }) => key === refused);
  return field === undefined ? null : { key: field.key, text: errorMessage(error) };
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

/** The body of the flow's start or reconnect, its way always named. */
type ConnectArgs = ConnectWayArgs & { readonly way: string };

/** The body the flow sends for `way`: its filled fields, the way, the ask. */
export function connectArgsOf(
  way: ConnectorWayView,
  values: Readonly<Record<string, string>>,
  ask: string | null,
): ConnectArgs {
  const fields: Record<string, string> = {};
  for (const field of way.fields) {
    const value = values[field.key] ?? '';
    if (value !== '') fields[field.key] = value;
  }
  return {
    way: way.id,
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(ask !== null ? { ask } : {}),
  };
}

function isAuthorize(
  result: StartConnectResult,
): result is Extract<StartConnectResult, { authorize_url: string }> {
  return 'authorize_url' in result;
}

/** The way chosen and its values, every way's kept while another is shown. */
function useWayForm(subject: ConnectSubject) {
  const { ways } = subject.connector;
  const [wayId, setWayId] = useState(() => initialWayOf(subject));
  const [values, setValues] = useState(() => initialValuesOf(subject));
  /** A submit of the way shown was pressed: its blank required fields are said. */
  const [submitted, setSubmitted] = useState(false);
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
  return {
    way: ways.find((candidate) => candidate.id === wayId) ?? ways[0],
    wayId,
    values: useMemo(() => values[wayId] ?? {}, [values, wayId]),
    setValue,
    chooseWay,
    submitted,
    setSubmitted,
  };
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
  const { way, wayId, values, setValue, chooseWay, submitted, setSubmitted } = useWayForm(subject);

  const oauth = useOAuthPopup({
    onSuccess: onConnected,
    onFailure: onNotConnected,
    settled,
  });

  const flow = useMutation({
    mutationFn: (args: ConnectArgs) =>
      subject.mode === 'connect'
        ? api.startConnect({ connector_id: connector.id, ...args })
        : api.reconnectConnection(subject.connection.connection_id, args),
    onSuccess: (result) => {
      if (isAuthorize(result)) return;
      refreshConnection(queryClient, result.connection_id);
      onConnected(connectionMadeOf(result));
    },
    onError: (error) => {
      onConnectFailed({ subject, error });
    },
  });

  const submit = useCallback(() => {
    // A submit starts with no verdict of an earlier save.
    flow.reset();
    if (way === undefined) return;
    setSubmitted(true);
    if (missingFieldsOf(way, values).length > 0) return;
    oauth.clearNotice();
    flow.mutate(connectArgsOf(way, values, ask), {
      onSuccess: (result) => {
        if (isAuthorize(result))
          oauth.start(result.authorize_url, { connector: connector.id, ask, pendingAct });
      },
    });
  }, [way, values, setSubmitted, oauth, flow, connector, ask, pendingAct]);

  const refusal = readConnectorRefusal(flow.error);
  const fieldRefusal = fieldRefusalOf(way, flow.error);
  return {
    way,
    wayId,
    chooseWay,
    values,
    setValue,
    submitted,
    submit,
    refusal,
    fieldRefusal,
    failure: refusal === null && fieldRefusal === null ? flow.error : null,
    oauthNotice: oauth.notice,
    clearOAuthNotice: oauth.clearNotice,
    pending: flow.isPending || oauth.pending,
    /** The popup is open and its callback has not come. */
    waiting: oauth.waiting,
    /** Close the popup, its sign-in cancelled. */
    cancelWait: oauth.cancel,
  };
}
