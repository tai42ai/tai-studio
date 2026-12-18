# @tai42/feature-connections

The Connections screen for the Studio: the services that carry a connector, each
with one badge per way it can be connected and a Connect; the person's private
connections; and the deployment's shared connections, which their owner reconnects,
disconnects or unshares. An administrator also sees the uninstalled marketplace
listings that ship a connector, each with Install and connect, and may share a
connection of theirs with everyone. Connect and Reconnect open one dialog whose
chooser picks the way; an OAuth way signs in through a popup (or a full-page
redirect when the popup is blocked), a form way takes its fields. A connection's
detail holds its sub-services. A session that may install also adds an MCP server by
its address ("Add MCP server"); a card's menu sets the client credentials of a
connector with an OAuth way and removes a server added by its address. A connector an
agent kind signs in through is worded as a sign-in: Sign in, Sign in again and Sign out
over the same routes. Depends only on `@tai42/studio-sdk`, `@tai42/api-client`, and
TanStack Query.

## Usage

```tsx
import { ConnectionsPage } from '@tai42/feature-connections';

<ConnectionsPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
