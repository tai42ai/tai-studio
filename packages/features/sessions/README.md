# @tai42/feature-sessions

The Sessions surface for the Studio: the caller's agent sessions and the act that opens one.
Depends only on `@tai42/studio-sdk`, `@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { SessionsPage } from '@tai42/feature-sessions';

<SessionsPage search={{ state: 'idle', agent: 'writer' }} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
