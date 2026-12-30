# @tai42/feature-agents

The agents surface for the Studio: the explorer of the caller's agent
templates, each with its kind and version, filed in the shared folder tree and
filtered by kind, visibility, name and tags; the agent editor page, with its
identity, instructions, environment, skills, tools, sandbox profile, sessions
and kind settings, its version history and its sharing; and the agent's
delete. Depends only on `@tai42/studio-sdk`, `@tai42/api-client`, and TanStack
Query.

## Usage

```tsx
import { AgentsPage } from '@tai42/feature-agents';

<AgentsPage />;
```

## License

Apache-2.0. See the repository `LICENSE`.
