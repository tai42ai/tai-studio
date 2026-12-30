/**
 * The owner's acts on a listed connection — share with everyone, unshare, disconnect, list its
 * tools again, save its own settings — and the fence on sharing. Each act tells its view's end how it ended from the act
 * itself, so the end runs whatever became of the dialog that started it.
 */
import type { ConnectionSettingsBody, DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { type ActEnd, type ActFailure, useApi, useCanWrite } from '@tai42/studio-sdk';
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';

import type { SubServicesSaved } from './connection-sub-services';
import type { OAuthNotice } from './oauth';
import { dropConnection, refreshConnection, storeListed } from './refresh-connection';
import type { ReloadingActEnds } from './reload-outcome';
import type { ConnectRefusal, ConnectSubject } from './use-connect-flow';

/** Whether the session is an administrator: the share act is fenced. */
export function useIsConnectionsAdmin(): boolean {
  return useCanWrite(apiRoutes.post_api_connections_connection_id_share.path);
}

/** A share with everyone, or its undoing. */
export type ShareAct = 'share' | 'unshare';

/** An act a view runs on a listed connection. */
export type ConnectionAct = ShareAct | 'disconnect' | 'list tools' | 'sub-services' | 'settings';

/** An act a view runs whose refusal its line names. */
export type ViewAct =
  ConnectionAct | ConnectSubject['mode'] | 'install' | 'delete' | 'remove client credentials';

/** An act on a listed connection the server refused: the connection it named, and how. */
export interface ConnectionActFailure {
  readonly id: string;
  readonly error: unknown;
}

/** An install the server refused: the listing it named, and how. */
export interface InstallRefusal {
  readonly name: string;
  readonly error: unknown;
}

/** The ends of an install: gone through or refused, and its reload where it fell short. */
export type InstallEnds = ReloadingActEnds<InstallRefusal>;

/** The ends of the acts a view runs on its listed connections. */
export interface ConnectionActEnds {
  readonly share: ActEnd<void, ConnectionActFailure>;
  readonly unshare: ActEnd<void, ConnectionActFailure>;
  readonly disconnect: ActEnd<DisconnectResult, ConnectionActFailure>;
  readonly listTools: ActEnd<void, ConnectionActFailure>;
  readonly subServices: ActEnd<SubServicesSaved, ConnectionActFailure>;
  readonly settings: ActEnd<void, ConnectionActFailure>;
  /** A connect or a reconnect the server refused. */
  readonly connect: ActFailure<ConnectRefusal>;
  /** A sign-in that ended without a connection. */
  readonly signIn: ActFailure<OAuthNotice>;
  /** The install's ends; one that goes through carries on in its dialog. */
  readonly install: InstallEnds;
}

/**
 * The key of a share or unshare a row makes at once. The replacement's confirmation
 * makes its share unkeyed, so a key filter finds only the rows' own.
 */
function rowActKey(act: ShareAct): readonly ['connection-row-act', ShareAct] {
  return ['connection-row-act', act];
}

/** An act that leaves its connection standing: once it went through, the connection is read again. */
function useStandingAct(
  send: (id: string) => Promise<unknown>,
  end: ActEnd<void, ConnectionActFailure>,
  mutationKey?: ReturnType<typeof rowActKey>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey,
    mutationFn: send,
    onSuccess: (_record, id) => {
      refreshConnection(queryClient, id);
      end.onDone();
    },
    onError: (error, id) => {
      end.onFailed({ id, error });
    },
  });
}

function useVisibilityAct(
  act: ShareAct,
  end: ActEnd<void, ConnectionActFailure>,
  mutationKey?: ReturnType<typeof rowActKey>,
) {
  const api = useApi();
  return useStandingAct(
    (id) => (act === 'share' ? api.shareConnection(id) : api.unshareConnection(id)),
    end,
    mutationKey,
  );
}

/** The share with everyone the replacement's confirmation makes. */
export function useShareAct(end: ActEnd<void, ConnectionActFailure>) {
  return useVisibilityAct('share', end);
}

/** The listing of the connector's tools over a connection, asked for again. */
export function useListToolsAct(end: ActEnd<void, ConnectionActFailure>) {
  const api = useApi();
  return useStandingAct((id) => api.listConnectionTools(id), end);
}

/** The save of a connection's own settings, in place of all it held. */
export function useSettingsAct(id: string, end: ActEnd<void, ConnectionActFailure>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: ConnectionSettingsBody['settings']) =>
      api.setConnectionSettings(id, { settings }),
    onSuccess: ({ settings }) => {
      storeListed(queryClient, id, { settings });
      refreshConnection(queryClient, id);
      end.onDone();
    },
    onError: (error) => {
      end.onFailed({ id, error });
    },
  });
}

/** The disconnect, made from the list or from the connector's detail. */
export function useDisconnectAct(end: ActEnd<DisconnectResult, ConnectionActFailure>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<DisconnectResult, Error, string>({
    mutationFn: (id: string) => api.deleteConnection(id),
    onSuccess: (result, id) => {
      dropConnection(queryClient, id);
      end.onDone(result);
    },
    onError: (error, id) => {
      end.onFailed({ id, error });
    },
  });
}

/** The acts a row makes at once: the share with everyone and the unshare. */
export function useRowActs(ends: ConnectionActEnds) {
  return {
    share: useVisibilityAct('share', ends.share, rowActKey('share')),
    unshare: useVisibilityAct('unshare', ends.unshare, rowActKey('unshare')),
  };
}

/** The ids of the connections whose `act`, made at once from their row, is in flight. */
function useRowActInFlight(act: ShareAct): ReadonlySet<string> {
  const ids = useMutationState({
    filters: { mutationKey: rowActKey(act), status: 'pending' },
    select: (mutation) => mutation.state.variables as string,
  });
  return new Set(ids);
}

/** The act a row made at once that is in flight on a connection, or null. */
export function useRowActsInFlight(): (id: string) => ShareAct | null {
  const sharing = useRowActInFlight('share');
  const unsharing = useRowActInFlight('unshare');
  return (id) => {
    if (sharing.has(id)) return 'share';
    if (unsharing.has(id)) return 'unshare';
    return null;
  };
}
