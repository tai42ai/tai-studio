/** TanStack Query keys for the publishing feature: a publication's reads beside its record. */
import { publicationKey } from '@tai42/studio-sdk';

/** A publication's versions (`GET /api/publications/{name}/versions`). */
export function publicationVersionsKey(name: string) {
  return [...publicationKey(name), 'versions'] as const;
}

/** The two lanes of an app (`GET /api/publications/{name}/app`). */
export function publicationAppKey(name: string) {
  return [...publicationKey(name), 'app'] as const;
}
