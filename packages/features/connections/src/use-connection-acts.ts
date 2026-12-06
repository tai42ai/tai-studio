/**
 * The owner's acts on a listed connection — share with everyone, unshare, disconnect —
 * and who acts. Each act refreshes the connections the screen lists; a disconnect
 * drops its purged record's read, which the server no longer answers. Each act tells
 * its view's end how it ended from the act itself, so the end runs whatever became of
 * the dialog that started it.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { useApi, useCanWrite, useCapabilities } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY } from './keys';
import type { OAuthNotice } from './oauth';
import type { Acting } from './services';

/** Who acts in this session (see {@link Acting}). */
export function useActing(): Acting {
  const { state } = useCapabilities();
  if (state.status !== 'ready') return { checked: true, principal: null };
  if (!state.projection.access_control_enabled) return { checked: false };
  return { checked: true, principal: state.projection.principal?.user_id ?? null };
}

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

/** Told how an act ended without going through, `failure` saying how. */
export interface ActFailure<F> {
  readonly onFailed: (failure: F) => void;
}

/** Told how an act ended: it went through with `result`, or it was refused with `error`. */
export interface ActEnd<R> extends ActFailure<unknown> {
  readonly onDone: (result: R) => void;
}

/** The ends of the acts a view runs on its listed connections. */
export interface ConnectionActEnds {
  readonly share: ActEnd<void>;
  readonly unshare: ActEnd<void>;
  readonly disconnect: ActEnd<DisconnectResult>;
  /** A sign-in that ended without a connection. */
  readonly signIn: ActFailure<OAuthNotice>;
  /** An install the server refused; one that goes through carries on in its dialog. */
  readonly install: ActFailure<unknown>;
}

function useVisibilityAct(act: ShareAct, end: ActEnd<void>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      act === 'share' ? api.shareConnection(id) : api.unshareConnection(id),
    onSuccess: (_record, id) => {
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      void queryClient.invalidateQueries({ queryKey: connectionKey(id) });
      end.onDone();
    },
    onError: (error) => {
      end.onFailed(error);
    },
  });
}

/** The share with everyone, made from a row or from the replacement's confirmation. */
export function useShareAct(end: ActEnd<void>) {
  return useVisibilityAct('share', end);
}

/** The disconnect, made from the list or from the record's detail. */
export function useDisconnectAct(end: ActEnd<DisconnectResult>) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation<DisconnectResult, Error, string>({
    mutationFn: (id: string) => api.disconnect(id),
    onSuccess: (result, id) => {
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      queryClient.removeQueries({ queryKey: connectionKey(id) });
      end.onDone(result);
    },
    onError: (error) => {
      end.onFailed(error);
    },
  });
}

/** The acts a row makes at once: the share with everyone and the unshare. */
export function useRowActs(ends: ConnectionActEnds) {
  return { share: useShareAct(ends.share), unshare: useVisibilityAct('unshare', ends.unshare) };
}
