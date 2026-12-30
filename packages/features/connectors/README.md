# @tai42/feature-connectors

The Connectors screen for the Studio: the connectors in the person's reach and
those they may connect, each with its source, their account, the shared one and
its first act, under a search, a filter and the categories. Under them stand the
person's connections no listed connector stands for and, for an administrator,
the uninstalled marketplace listings that ship a connector, each with Install
and connect. A person with write access adds a custom connector and edits their
own. A connector's page holds its connections with their sub-services, its tools
and what it is. Connect and Reconnect open one dialog whose chooser picks the
way; an OAuth way signs in through a popup (or a full-page redirect when the
popup is blocked), a form way takes its fields, a way without a credential
connects at once, and an external way is finished at the service. Where the
session that asked needs the person's word for the new connection, the line of
the finished connect takes it. An administrator sets the client credentials of a
plugin's connector with an OAuth way and shares a connection of theirs with
everyone. A connector an agent kind signs in through is worded as a sign-in:
Sign in, Sign in again and Sign out over the same routes. Depends only on
`@tai42/studio-sdk`, `@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { ConnectionsPage } from '@tai42/feature-connectors';

<ConnectionsPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
