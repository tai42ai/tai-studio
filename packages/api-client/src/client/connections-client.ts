/** Connection lifecycle sub-client. */
import { z } from 'zod';

import { ApiError } from '../errors';
import { apiRoutes, buildPath } from '../generated/api-routes';
import type {
  connectionSettingsRequest,
  patchSubServicesRequest,
  reconnectRequest,
  startConnectRequest,
} from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** How a connect or a reconnect goes: the way chosen, its typed fields, where to land after, the ask it completes. */
export type ConnectWayArgs = z.input<typeof reconnectRequest>;

/** The body of `POST /api/connections/start`. */
export type StartConnectArgs = z.input<typeof startConnectRequest>;

/** A connection's new sub-service selection, and where a consent it needs lands after. */
export type SubServicesBody = z.input<typeof patchSubServicesRequest>;

/** A connection's own settings, in place of all it held. */
export type ConnectionSettingsBody = z.input<typeof connectionSettingsRequest>;

const refusedCompletion = z.object({ data: s.oauthCompleteRefusal });

/** The refusal a completion's 400 names in its `{ data }` body; any other failure is thrown again. */
function completionRefusal(error: unknown): s.OAuthCompleteResult {
  if (error instanceof ApiError && error.status === 400) {
    const refused = refusedCompletion.safeParse(error.body);
    if (refused.success) return refused.data.data;
  }
  throw error;
}

/** The flows that make a connection or widen what it reaches: a connect, a reconnect, a sign-in's end. */
function connectionFlows({ req }: Transport) {
  return {
    startConnect: (body: StartConnectArgs) =>
      req(apiRoutes.post_api_connections_start.path, s.startConnectResult, {
        method: 'POST',
        body,
      }),
    reconnectConnection: (id: string, body: ConnectWayArgs) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_reconnect.path, {
          connection_id: id,
        }),
        s.startConnectResult,
        { method: 'POST', body },
      ),
    // The owner's yes to the ask their connect or reconnect left waiting on it.
    confirmConnectionAsk: (id: string, ask: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_confirm_ask.path, {
          connection_id: id,
        }),
        s.connectionFlowView,
        { method: 'POST', body: { ask } },
      ),
    setSubServices: (id: string, body: SubServicesBody) =>
      req(
        buildPath(apiRoutes.put_api_connections_connection_id_sub_services.path, {
          connection_id: id,
        }),
        s.patchSubServicesResult,
        { method: 'PUT', body },
      ),
    // `iss` is the redirect's issuer parameter and `extras` its other ones, each sent when the
    // redirect carried it.
    completeOAuth: (
      state: string,
      code: string,
      error?: string,
      iss?: string,
      extras?: Readonly<Record<string, string>>,
    ): Promise<s.OAuthCompleteResult> =>
      req(apiRoutes.post_api_connections_oauth_complete.path, s.oauthCompleteResult, {
        method: 'POST',
        body: { state, code, error, iss, extras },
      }).catch(completionRefusal),
  };
}

export function connectionsClient(t: Transport) {
  const { req } = t;
  return {
    listConnections: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_connections.path, s.connectionsList, { signal }),
    getConnection: (id: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_connections_connection_id.path, { connection_id: id }),
        s.connectionView,
        { signal },
      ),
    deleteConnection: (id: string) =>
      req(
        buildPath(apiRoutes.delete_api_connections_connection_id.path, { connection_id: id }),
        s.disconnectResult,
        { method: 'DELETE' },
      ),
    setConnectionSettings: (id: string, body: ConnectionSettingsBody) =>
      req(
        buildPath(apiRoutes.put_api_connections_connection_id_settings.path, {
          connection_id: id,
        }),
        s.connectionSettingsResult,
        { method: 'PUT', body },
      ),
    // Lists the connector's tools again over this connection.
    listConnectionTools: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_list_tools.path, {
          connection_id: id,
        }),
        s.connectionView,
        { method: 'POST' },
      ),
    // A connection is shared with the whole deployment or not at all.
    shareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_share.path, { connection_id: id }),
        s.connectionShare,
        { method: 'POST', body: { with: '*' } },
      ),
    unshareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_unshare.path, { connection_id: id }),
        s.sharedRecord,
        { method: 'POST' },
      ),
    // Every stored connection, client and secret variable is written again under the current encryption key.
    reencryptTokens: () =>
      req(apiRoutes.post_api_connections_tokens_reencrypt.path, s.connectorReencryptResult, {
        method: 'POST',
      }),
    ...connectionFlows(t),
  };
}
