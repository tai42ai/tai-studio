# @tai42/feature-settings

The settings surface for the Studio: a config-mode header above a tabbed
workbench — Settings, Environment, Profiles, API keys, Sandbox profiles, Service
principals, Backup and Roles, each shown where the caller's access reaches what it
reads — over the skeleton's configuration. Depends on `@tai42/studio-sdk`, `@tai42/api-client`, TanStack Query,
and `@dnd-kit/core` (the drag-and-drop scope mapper in Access control).

## Usage

```tsx
import { SettingsPage } from '@tai42/feature-settings';

<SettingsPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
