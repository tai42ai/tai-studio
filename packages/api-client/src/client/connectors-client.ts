/** Connector catalog and connection lifecycle sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import * as s from '../schemas';
import type { Transport } from './transport';

/** How a connect or a reconnect goes: the way chosen, its typed fields, where to land after. */
export interface ConnectWayArgs {
  /** The way's id; omitted for a connector of one way. */
  readonly way?: string;
  readonly fields?: Record<string, string>;
  readonly return_url?: string;
  /** The connect ask this flow completes. */
  readonly ask?: string;
}

/** The body of `POST /api/connections/start`. */
export interface StartConnectArgs extends ConnectWayArgs {
  readonly connector_id: string;
}

export function connectorsClient(t: Transport) {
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
    startConnect: (args: StartConnectArgs) =>
      req(apiRoutes.post_api_connections_start.path, s.startConnectResult, {
        method: 'POST',
        body: args,
      }),
    disconnect: (id: string) =>
      req(
        buildPath(apiRoutes.delete_api_connections_connection_id.path, { connection_id: id }),
        s.disconnectResult,
        { method: 'DELETE' },
      ),
    reconnect: (id: string, args: ConnectWayArgs = {}) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_reconnect.path, {
          connection_id: id,
        }),
        s.startConnectResult,
        { method: 'POST', body: args },
      ),
    setSubServices: (id: string, enabled_sub_services: string[], return_url?: string) =>
      req(
        buildPath(apiRoutes.put_api_connections_connection_id_sub_services.path, {
          connection_id: id,
        }),
        s.patchSubServicesResult,
        { method: 'PUT', body: { enabled_sub_services, return_url } },
      ),
    // A connection is shared with the whole deployment or not at all.
    shareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_share.path, { connection_id: id }),
        s.sharedRecordView,
        { method: 'POST', body: { with: '*' } },
      ),
    unshareConnection: (id: string) =>
      req(
        buildPath(apiRoutes.post_api_connections_connection_id_unshare.path, { connection_id: id }),
        s.sharedRecordView,
        { method: 'POST' },
      ),
    // `iss` is the redirect's issuer parameter, sent when the redirect carried one.
    completeOAuth: (state: string, code: string, error?: string, iss?: string) =>
      req(apiRoutes.post_api_connections_oauth_complete.path, s.oauthCompleteResult, {
        method: 'POST',
        body: { state, code, error, iss },
      }),
  };
}
