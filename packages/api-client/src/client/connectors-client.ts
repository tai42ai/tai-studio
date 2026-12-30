/** Connectors sub-client: the list, a custom connector's create, edit, delete and share, and client credentials. */
import type { z } from 'zod';

import { apiRoutes, buildPath } from '../generated/api-routes';
import type { connectorCreate, connectorEdit, vendorAppRequest } from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** The body of `POST /api/connectors`. */
export type ConnectorCreateBody = z.input<typeof connectorCreate>;

/** The body of `PUT /api/connectors/{connector_id}`. */
export type ConnectorEditBody = z.input<typeof connectorEdit>;

/** The client credentials' body; its `client_secret` is never read back. */
export type VendorAppBody = z.input<typeof vendorAppRequest>;

/** A connector's client credentials: read, set, removed, and where to register one. */
function clientCredentials({ req }: Transport) {
  return {
    getVendorApp: (connector: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_connectors_connector_id_vendor_app.path, {
          connector_id: connector,
        }),
        s.vendorApp,
        { signal },
      ),
    setVendorApp: (connector: string, body: VendorAppBody) =>
      req(
        buildPath(apiRoutes.put_api_connectors_connector_id_vendor_app.path, {
          connector_id: connector,
        }),
        s.vendorApp,
        { method: 'PUT', body },
      ),
    // Answers the vendor app it removed.
    deleteVendorApp: (connector: string) =>
      req(
        buildPath(apiRoutes.delete_api_connectors_connector_id_vendor_app.path, {
          connector_id: connector,
        }),
        s.vendorApp,
        { method: 'DELETE' },
      ),
    getVendorAppDiscovery: (connector: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_connectors_connector_id_vendor_app_discovery.path, {
          connector_id: connector,
        }),
        s.vendorAppDiscovery,
        { signal },
      ),
  };
}

export function connectorsClient(t: Transport) {
  const { req } = t;
  return {
    listConnectors: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_connectors.path, s.connectors, { signal }),
    getConnector: (connector: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_connectors_connector_id.path, { connector_id: connector }),
        s.connectorRead,
        {
          signal,
        },
      ),
    // One probe of a server's URL for its sign-in; it stores nothing.
    discoverConnector: (url: string, signal?: AbortSignal) =>
      req(apiRoutes.post_api_connectors_discover.path, s.connectorDiscovery, {
        method: 'POST',
        body: { url },
        signal,
      }),
    createConnector: (body: ConnectorCreateBody) =>
      req(apiRoutes.post_api_connectors.path, s.connectorView, { method: 'POST', body }),
    editConnector: (connector: string, body: ConnectorEditBody) =>
      req(
        buildPath(apiRoutes.put_api_connectors_connector_id.path, { connector_id: connector }),
        s.connectorEdited,
        {
          method: 'PUT',
          body,
        },
      ),
    deleteConnector: (connector: string) =>
      req(
        buildPath(apiRoutes.delete_api_connectors_connector_id.path, { connector_id: connector }),
        s.connectorDeleted,
        { method: 'DELETE' },
      ),
    shareConnector: (connector: string, body: s.ShareRequest) =>
      req(
        buildPath(apiRoutes.post_api_connectors_connector_id_share.path, {
          connector_id: connector,
        }),
        s.connectorView,
        { method: 'POST', body },
      ),
    unshareConnector: (connector: string) =>
      req(
        buildPath(apiRoutes.post_api_connectors_connector_id_unshare.path, {
          connector_id: connector,
        }),
        s.connectorView,
        { method: 'POST' },
      ),
    ...clientCredentials(t),
  };
}
