# @tai42/feature-publishing

The Publishing surface for the Studio: the publications a caller reaches, each one's own page
with its versions, and the domain they are published under. Depends only on
`@tai42/studio-sdk`, `@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { PublishingPage } from '@tai42/feature-publishing';

<PublishingPage search={{ tab: 'domain' }} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
