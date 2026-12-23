import type { ServedConstants } from '@tai42/api-client';

/** The served-media grammar an injected client carries: the platform's published values. */
export const MEDIA_GRAMMAR = {
  MEDIA_ROUTE_PREFIX: '/api/interactions/media/',
  MEDIA_ID_PATTERN: '[A-Za-z0-9_-]{43}',
} satisfies Pick<ServedConstants, 'MEDIA_ROUTE_PREFIX' | 'MEDIA_ID_PATTERN'>;
