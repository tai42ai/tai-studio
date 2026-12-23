/** Connector catalog and connection lifecycle schemas. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

export const subServiceView = openapi.subServiceView;

export const configFieldView = openapi.configFieldSpec;

/** One way a connector declares to connect it: its kind, its label and the fields it asks. */
export const connectorWayView = openapi.connectorWayView;
export type ConnectorWayView = z.infer<typeof connectorWayView>;

/** One connector an installed item carries. */
export const connectorView = openapi.connectorView;
export type ConnectorView = z.infer<typeof connectorView>;

/**
 * One `connector_category` grouping row served alongside the catalog: the UI's
 * label and sort key for the connectors it groups.
 */
export const connectorCategoryView = openapi.connectorCategoryView;
export type ConnectorCategoryView = z.infer<typeof connectorCategoryView>;

/** `GET /api/connections/connectors` — the connectors plus the category groupings. */
export const connectors = openapi.connectorsResponse;
export type ConnectorsResponse = z.infer<typeof connectors>;

/**
 * One connection. `unreachable_sub_services` names the sub-services whose MCP server did
 * not answer a live reachability probe: populated only on the single-connection GET (the
 * list projection is probe-free and always sends `[]`).
 */
export const connectionView = openapi.connectionView;
export type ConnectionView = z.infer<typeof connectionView>;

/** The caller's own connections and the shared ones; `unhealthy` counts those not `connected`. */
export const connectionsList = openapi.connectionsListResponse;

/** The body a connect starts with. */
export const startConnectRequest = openapi.startConnectRequest;

/** The body a reconnect starts with. */
export const reconnectRequest = openapi.reconnectRequest;

/**
 * A connect or a reconnect: an `oauth` way's authorize URL, or a `form` way's record with
 * what the flow says of the connect ask it named.
 */
export const startConnectResult = openapi.startConnectOutcome;
export type StartConnectResult = z.infer<typeof startConnectResult>;

export const disconnectResult = openapi.disconnectResponse;
export type DisconnectResult = z.infer<typeof disconnectResult>;

/** The body that replaces a connection's sub-service selection. */
export const patchSubServicesRequest = openapi.patchSubServicesRequest;

export const patchSubServicesResult = openapi.patchSubServicesResponse;

/** What the re-encryption sweep counted, with the rows it could not open named. */
export const connectorReencryptResult = openapi.connectorReencryptResult;
export type ConnectorReencryptResult = z.infer<typeof connectorReencryptResult>;

export const oauthCompleteResult = openapi.oAuthCompletionResult;
export type OAuthCompleteResult = z.infer<typeof oauthCompleteResult>;
