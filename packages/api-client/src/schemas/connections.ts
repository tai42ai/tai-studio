/** Connection lifecycle schemas: the records, the flows that make them and the acts on them. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/**
 * One connection. `connector_display_name` is the connector's name as the connection was last
 * made; `unavailable` is why the caller may not use its connector, `null` where they may;
 * `details` are the account's plain facts; `values` are the way's non-secret field values,
 * `null` to everyone but the owner; `grant` is where a discovered sign-in was obtained;
 * `credential_written_at` is the last connect or reconnect; `settings` are the ones it sets for
 * itself, the installation's standing for each left out. `unreachable_sub_services` names
 * the sub-services whose MCP server did not answer a live reachability probe: populated only
 * on the single-connection GET (the list projection is probe-free and always sends `[]`).
 */
export const connectionView = openapi.connectionView;
export type ConnectionView = z.infer<typeof connectionView>;

/** The caller's own connections and the shared ones; `unhealthy` counts those not `connected`. */
export const connectionsList = openapi.connectionsListResponse;

/**
 * A connection as a connect, a reconnect or a confirm answers it, with what the flow says of
 * the connect ask it named: `ask_held` why the ask stays open, `ask_closed` why it was closed
 * already, `ask_confirm` what the caller is asked to confirm before it is answered.
 */
export const connectionFlowView = openapi.connectionFlowView;
export type ConnectionFlowView = z.infer<typeof connectionFlowView>;

/** A connection's sharing after its share; `replaced_connection_id` is the shared connection it took the place of. */
export const connectionShare = openapi.connectionShareView;
export type ConnectionShare = z.infer<typeof connectionShare>;

/** The body a connect starts with. */
export const startConnectRequest = openapi.startConnectRequest;

/** The body a reconnect starts with. */
export const reconnectRequest = openapi.reconnectRequest;

/**
 * A connect or a reconnect: the URL an `oauth` or `external` way opens, or the record a `form`
 * or `none` way made with what the flow says of the connect ask it named.
 */
export const startConnectResult = openapi.startConnectOutcome;
export type StartConnectResult = z.infer<typeof startConnectResult>;

/** A disconnect's answer: what the vendor said of the credential, with its status where it answered one. */
export const disconnectResult = openapi.disconnectResponse;
export type DisconnectResult = z.infer<typeof disconnectResult>;

/** The body that replaces a connection's sub-service selection. */
export const patchSubServicesRequest = openapi.patchSubServicesRequest;

export const patchSubServicesResult = openapi.patchSubServicesResponse;

/** The body that replaces a connection's own settings, in the shape its connector declares. */
export const connectionSettingsRequest = openapi.connectionSettingsRequest;

/** What is stored of a connection's own settings after a write of them. */
export const connectionSettingsResult = openapi.connectionSettingsResponse;

/** What the re-encryption sweep counted, with the rows it could not open named. */
export const connectorReencryptResult = openapi.connectorReencryptResult;
export type ConnectorReencryptResult = z.infer<typeof connectorReencryptResult>;

/** A completion the door refused, the body of its 400. */
export const oauthCompleteRefusal = z.discriminatedUnion('kind', [
  openapi.oAuthFailed,
  openapi.oAuthNotConfigured,
]);

/** How a sign-in's completion ended: made, cancelled or refused. */
export const oauthCompleteResult = z.discriminatedUnion('kind', [
  ...openapi.oAuthCompletionResult.options,
  ...oauthCompleteRefusal.options,
]);
export type OAuthCompleteResult = z.infer<typeof oauthCompleteResult>;
