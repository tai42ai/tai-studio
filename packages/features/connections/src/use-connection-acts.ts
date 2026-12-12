/**
 * The owner's acts on a listed connection — share with everyone, unshare, disconnect —
 * and the fence on sharing. Each act tells its view's end how it ended from the act
 * itself, so the end runs whatever became of the dialog that started it.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { type ActEnd, type ActFailure, useApi, useCanWrite } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { OAuthNotice } from './oauth';
import { dropConnection, refreshConnection } from './refresh-connection';

/** Whether the session is an administrator: the share act is fenced. */
export function useIsConnectionsAdmin(): boolean {
  return useCanWrite(apiRoutes.post_api_connections_connection_id_share.path);
}

/** A share with everyone, or its undoing. */
export type ShareAct = 'share' | 'unshare';

/** An act a view runs on a listed connection. */
export type ConnectionAct = ShareAct | 'disconnect';

/** An act a view runs whose refusal its line names. */
export type ViewAct = ConnectionAct | 'sub-services' | 'install';

/** An act on a listed connection the server refused: the connection it named, and how. */
export interface ConnectionActFailure {
  readonly id: string;
  readonly error: unknown;
}

/** The ends of the acts a view runs on its listed connections. */
export interface ConnectionActEnds {
  readonly share: ActEnd<void, ConnectionActFailure>;
  readonly unshare: ActEnd<void, ConnectionActFailure>;
  readonly disconnect: ActEnd<DisconnectResult, ConnectionActFailure>;
  /** A sign-in that ended without a connection. */
  readonly signIn: ActFailure<OAuthNotice>;
  /** An install the server refused; one that goes through carries on in its dialog. */
  readonly install: ActFailure<unknown>;
}

function useVisibilityAct(act: ShareAct, end: ActEnd<void, ConnectionActFailure>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      act === 'share' ? api.shareConnection(id) : api.unshareConnection(id),
    onSuccess: (_record, id) => {
      refreshConnection(queryClient, id);
      end.onDone();
    },
    onError: (error, id) => {
      end.onFailed({ id, error });
    },
  });
}

/** The share with everyone, made from a row or from the replacement's confirmation. */
export function useShareAct(end: ActEnd<void, ConnectionActFailure>) {
  return useVisibilityAct('share', end);
}

/** The disconnect, made from the list or from the record's detail. */
export function useDisconnectAct(end: ActEnd<DisconnectResult, ConnectionActFailure>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<DisconnectResult, Error, string>({
    mutationFn: (id: string) => api.disconnect(id),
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
  return { share: useShareAct(ends.share), unshare: useVisibilityAct('unshare', ends.unshare) };
}
