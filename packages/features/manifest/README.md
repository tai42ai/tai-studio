# @tai42/feature-manifest

The manifest surface for the Studio: inspect the preserved manifest, edit its MCP
server configuration and read each server's live status, inspect the loaded
extensions and the manifest's extension settings, and edit manifest sections; and
list the derived sub-MCP servers on the Served endpoints page. Connecting a service
that carries a connector and choosing its sub-services happen on the Connections
screen (`@tai42/feature-connections`). Depends only on `@tai42/studio-sdk`,
`@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { ManifestPage } from '@tai42/feature-manifest';

<ManifestPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
