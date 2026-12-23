/** Connector catalog and connection lifecycle sub-client. */
import type { z } from 'zod';

import { apiRoutes, buildPath } from '../generated/api-routes';
import type { patchSubServicesRequest, reconnectRequest, startConnectRequest } from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** How a connect or a reconnect goes: the way chosen, its typed fields, where to land after, the ask it completes. */
export type ConnectWayArgs = z.input<typeof reconnectRequest>;

/** The body of `POST /api/connections/start`. */
export type StartConnectArgs = z.input<typeof startConnectRequest>;

/** A connection's new sub-service selection, and where a consent it needs lands after. */
export type SubServicesBody = z.input<typeof patchSubServicesRequest>;

export function connectionsClient(t: Transport) {
  const { req } = t;
  return {
    listConnectors: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_connections_connectors.path, s.connectors, { signal }),
    listConnections: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_connections.path, s.connectionsList, { signal }),
    getConnection: (id: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_connections_connection_id.path, { connection_id: id }),
        s.connectionView,
        { signal },
      ),
    startConnect: (body: StartConnectArgs) =>
      req(apiRoutes.post_api_connections_start.path, s.startConnectResult, {
        method: 'POST',
        body,
      }),
    deleteConnection: (id: string) =>
      req(
        buildPath(apiRoutes.delete_api_connections_connection_id.path, { connection_id: id }),
        s.disconnectResult,
        { method: 'DELETE' },
      ),
    reconnectConnection: (id: string, body: ConnectWayArgs) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_reconnect.path, {
          connection_id: id,
        }),
        s.startConnectResult,
        { method: 'POST', body },
      ),
    setSubServices: (id: string, body: SubServicesBody) =>
      req(
        buildPath(apiRoutes.put_api_connections_connection_id_sub_services.path, {
          connection_id: id,
        }),
        s.patchSubServicesResult,
        { method: 'PUT', body },
      ),
    // A connection is shared with the whole deployment or not at all.
    shareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_share.path, { connection_id: id }),
        s.sharedRecord,
        { method: 'POST', body: { with: '*' } },
      ),
    unshareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_unshare.path, { connection_id: id }),
        s.sharedRecord,
        { method: 'POST' },
      ),
    // `iss` is the redirect's issuer parameter, sent when the redirect carried one.
    completeOAuth: (state: string, code: string, error?: string, iss?: string) =>
      req(apiRoutes.post_api_connections_oauth_complete.path, s.oauthCompleteResult, {
        method: 'POST',
        body: { state, code, error, iss },
      }),
    // Every stored connection and vendor app is written again under the current encryption key.
    reencryptTokens: () =>
      req(apiRoutes.post_api_connections_tokens_reencrypt.path, s.connectorReencryptResult, {
        method: 'POST',
      }),
  };
}
