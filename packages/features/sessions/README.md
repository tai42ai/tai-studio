# @tai42/feature-sessions

The Sessions tab of the Studio's Agents page, a `HandedTab` of the SDK the shell
hands to it: the caller's agent sessions, the act that opens one, and a
session's own screen: its timeline, questions, composer, record and workspace files.
Depends only on `@tai42/studio-sdk`, `@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { AgentsPage } from '@tai42/feature-agents';
import { sessionsTab } from '@tai42/feature-sessions';

<AgentsPage search={search} sessions={sessionsTab} apps={apps} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
