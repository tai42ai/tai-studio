/**
 * TanStack Query keys for the Media formats screen. Centralised so the queries and
 * the mutations that invalidate them can never drift apart.
 */

/** The formats a line may name (`GET /api/media-formats`). */
export const mediaFormatsKey = ['media-formats', 'formats'] as const;

/** The conversions for everyone and the caller's own (`GET /api/media-formats/conversions`). */
export const conversionsKey = ['media-formats', 'conversions'] as const;

/** The places the caller may read (`GET /api/media-formats/places`). */
export const conversionPlacesKey = ['media-formats', 'places'] as const;
