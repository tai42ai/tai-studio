/**
 * The connectors' schemas: the list, one connector's view, the custom connector types with the
 * bodies that create and edit one, and a connector's client credentials.
 */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One category the connectors are grouped under: its label and its place. */
export const connectorCategoryView = openapi.connectorCategory;
export type ConnectorCategoryView = z.infer<typeof connectorCategoryView>;

/** One value a person enters: `name` is the header or the variable it is sent as, after `prefix`. */
export const connectorFieldView = openapi.wayFieldView;
export type ConnectorFieldView = z.infer<typeof connectorFieldView>;

/**
 * One way to connect a connector: its kind, its label and the fields it asks. `issuer` and
 * `automatic_client` are an `oauth` way's, `null` on any other; its `issuer` is `null` too where
 * the sign-in service is not read yet. `automatic_client` is how a sign-in gets a client where
 * none is stored: a client-identity `document`, a `dynamic` registration, or `none`, where
 * someone sets client credentials first.
 */
export const connectorWayView = openapi.connectorWayView;
export type ConnectorWayView = z.infer<typeof connectorWayView>;

/**
 * One sub-service: `title` is the one its server is mounted under, `launch` where that server
 * runs, its `url` an `http` launch's.
 */
export const connectorSubServiceView = openapi.subServiceView;
export type ConnectorSubServiceView = z.infer<typeof connectorSubServiceView>;

/**
 * A connector in the caller's reach. `name` is what its tools' served names start with,
 * `client_credentials` whether client credentials are stored, `null` without an `oauth` way.
 * `source` is an installed plugin's item, or the person who made it. `details_labels` name the
 * facts of its connections' details. `connection_settings_schema` is the JSON schema of what one
 * of its connections may set for itself, `null` where that is nothing. `exclude_tools` are the
 * tools a custom connector's pick leaves out, by the server's names, `null` to everyone but its
 * maker. `others_connected` counts the connections other people hold, for the maker of a custom
 * connector and an administrator on a marketplace one, `null` to anyone else.
 */
export const connectorView = openapi.connectorView;
export type ConnectorView = z.infer<typeof connectorView>;

/** Where a connector comes from: an installed plugin's item, or a person who made it. */
export const connectorSource = connectorView.shape.source;
export type ConnectorSource = z.infer<typeof connectorSource>;

/** A connector's own copy: `about` where its server runs, `connect` what a person reads as they connect. */
export const connectorLines = openapi.connectorLines;
export type ConnectorLines = z.infer<typeof connectorLines>;

/**
 * A connector the caller may connect and nothing else, reached through a thing shared with them:
 * what its row and its connect dialog show. `listing` is what lists its server's tools: a person's
 * `connect`, or the owner's `write` of the record.
 */
export const connectableConnectorView = openapi.connectableConnectorView;
export type ConnectableConnectorView = z.infer<typeof connectableConnectorView>;

/**
 * `GET /api/connectors`: the connectors the caller reaches or may connect, the categories, the
 * types a custom one is of, and the deployment's OAuth callback URLs.
 */
export const connectors = openapi.connectorsView;
export type ConnectorsResponse = z.infer<typeof connectors>;

/** One row of the connectors' list: `connectable` stands on one the caller may only connect. */
export const listedConnector = connectors.shape.connectors.element;
export type ListedConnector = z.infer<typeof listedConnector>;

/** One tool of a connector's kept listings: whether its pick keeps it, and why it was skipped. */
export const connectorToolView = openapi.connectorToolView;
export type ConnectorToolView = z.infer<typeof connectorToolView>;

/** A connector a definition names, the names `null` where it is out of the owner's reach or gone. */
export const definitionConnector = z.object({
  id: z.string(),
  display_name: z.string().nullable(),
  owner_display_name: z.string().nullable(),
});
export type DefinitionConnector = z.infer<typeof definitionConnector>;

/** A variable a definition names, its facts `null` where it is out of the owner's reach or gone. */
export const definitionVariable = z.object({
  name: z.string(),
  secret: z.boolean().nullable(),
  owner_display_name: z.string().nullable(),
});
export type DefinitionVariable = z.infer<typeof definitionVariable>;

/**
 * A definition by field, each value as its type's declaration kinds it. Hand-written with the two
 * above: the spec carries a definition's values as open ones.
 */
export const connectorDefinition = z.record(
  z.string(),
  z.union([
    z.string(),
    z.array(z.string()),
    z.record(z.string(), z.string()),
    z.array(definitionConnector),
    z.array(definitionVariable),
  ]),
);
export type ConnectorDefinition = z.infer<typeof connectorDefinition>;

/** What a person gives to connect a custom connector, as its maker declared it; the stored client's secret is never read back. */
export const connectorCredential = openapi.customConnectorDetailView.shape.credential;
export type ConnectorCredential = z.infer<typeof connectorCredential>;

/**
 * One connector in the caller's reach with its tools; the last three are a custom connector's,
 * else `null`. Hand-written: the spec publishes a custom connector's detail beside any other's,
 * and the client reads both as one.
 */
export const connectorDetail = openapi.connectorDetailView.extend({
  definition: connectorDefinition.nullable().default(null),
  credential: connectorCredential.nullable().default(null),
  lines: connectorLines.nullable().default(null),
});
export type ConnectorDetail = z.infer<typeof connectorDetail>;

/** The one read's answer: the detail, or the view of a connector the caller may only connect. */
export const connectorRead = z.union([connectableConnectorView, connectorDetail]);
export type ConnectorRead = z.infer<typeof connectorRead>;

/**
 * One field of a type's definition. `example` is the value a new connector's field starts from.
 * An edit of an `ends_connections` field ends the connections; one of a `starts` field starts the
 * server and lists it.
 */
export const connectorDefinitionField = openapi.definitionField;
export type ConnectorDefinitionField = z.infer<typeof connectorDefinitionField>;

/**
 * One type a custom connector is of, as it declares itself. `unavailable_reason` is why this
 * deployment does not offer it, `null` where it does. `credential.field_name` is the pattern of a
 * form field's name, `null` on a type that takes no form.
 */
export const connectorTypeView = openapi.connectorTypeView;
export type ConnectorTypeView = z.infer<typeof connectorTypeView>;

/** What a probe of a server's URL found: its sign-in, `null` where it publishes none, and a name for it. */
export const connectorDiscovery = openapi.connectorDiscoveryView;
export type ConnectorDiscovery = z.infer<typeof connectorDiscovery>;

/** The body that creates a custom connector, private where `with` is absent. */
export const connectorCreate = openapi.connectorCreate;

/** The body that edits a custom connector: a field absent is kept, an empty `exclude_tools` offers every tool. */
export const connectorEdit = openapi.connectorEdit;

/** An edit's answer, with how many connections it ended. */
export const connectorEdited = openapi.connectorEditResult;
export type ConnectorEdited = z.infer<typeof connectorEdited>;

/** A delete's answer: how many connections it ended. */
export const connectorDeleted = openapi.connectorDeleteResult;
export type ConnectorDeleted = z.infer<typeof connectorDeleted>;

/**
 * A connector's client credentials: the client id, its method and issuer, and whether a secret is
 * set. The method and `secret_set` are `null` only on a removal's answer whose secret no key opened.
 */
export const vendorApp = openapi.vendorAppView;
export type VendorApp = z.infer<typeof vendorApp>;

/**
 * The sign-in services a connector lists, the redirect URIs an app registered by hand must allow,
 * whether a client is set, and how a sign-in gets one where none is.
 */
export const vendorAppDiscovery = openapi.vendorAppDiscoveryView;
export type VendorAppDiscovery = z.infer<typeof vendorAppDiscovery>;

/** The body that sets a connector's client credentials; its `client_secret` is never read back. */
export const vendorAppRequest = openapi.vendorAppRequest;
