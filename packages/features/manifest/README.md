# @tai42/feature-manifest

The manifest surface for the Studio: inspect the preserved manifest, edit its MCP
server configuration and read each server's live status, see the servers the
connectors mount and choose the tools an installed connector's server binds, inspect
the loaded extensions and the manifest's extension settings, and edit manifest
sections; and list the derived sub-MCP servers on the Served endpoints page.
Connecting to a connector and adding a custom one happen on the Connectors screen
(`@tai42/feature-connectors`), which each entry that uses a connector and each
connector's server links to. Depends only on `@tai42/studio-sdk`,
`@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { ManifestPage } from '@tai42/feature-manifest';

<ManifestPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
