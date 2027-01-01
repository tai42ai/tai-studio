# @tai42/feature-agents

The Agents page of the Studio: one page with the tabs "Agents", "Sessions" and
"Apps", each shown where the caller's access covers its list. The shell hands it
the Sessions and Apps tabs, each a `HandedTab` of the SDK. The Agents tab is the
explorer of the caller's agent templates, each with its kind and version, filed
in the shared folder tree and filtered by kind, visibility, name and tags; the
agent editor page, with its identity, instructions, environment, skills, tools,
sandbox profile, sessions and kind settings, its version history and its
sharing; and the agent's delete. Depends only on `@tai42/studio-sdk`,
`@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { AgentsPage, appsTab } from '@tai42/feature-agents';

// Made once, outside a render.
const APPS_TAB = appsTab({ NewPublicationDialog, DeletePublicationDialog, PublicationPage });

<AgentsPage search={search} sessions={sessionsTab} apps={APPS_TAB} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
