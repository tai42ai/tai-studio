/** The screen's three reads, as the options a query takes, and what each write reads again. */
import type { ApiClient, ConversionPlace } from '@tai42/api-client';
import {
  agentTemplateKey,
  conversationRoutesKey,
  type QueryReads,
  readAgain,
} from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { conversionPlacesKey, conversionsKey, mediaFormatsKey } from './keys';
import { AGENT_KIND, ROUTE_KIND } from './place-kinds';

interface ReadContext {
  readonly signal: AbortSignal;
}

/** The formats a line may name (`GET /api/media-formats`). */
export function mediaFormatsQuery(api: ApiClient) {
  return {
    queryKey: mediaFormatsKey,
    queryFn: async ({ signal }: ReadContext) => (await api.listMediaFormats(signal)).items,
  };
}

/** The conversions for everyone and the reader's own (`GET /api/media-formats/conversions`). */
export function conversionsQuery(api: ApiClient) {
  return {
    queryKey: conversionsKey,
    queryFn: async ({ signal }: ReadContext) => (await api.listMediaConversions(signal)).items,
  };
}

/** The places the reader may read (`GET /api/media-formats/places`). */
export function conversionPlacesQuery(api: ApiClient) {
  return {
    queryKey: conversionPlacesKey,
    queryFn: async ({ signal }: ReadContext) => (await api.listConversionPlaces(signal)).items,
  };
}

/**
 * Read again what a write to either list of conversions changes: the conversions, and the places,
 * whose lines may run another tool. Settles with the conversions.
 */
export function readAgainAfterConversionWrite(queryClient: QueryReads): Promise<void> {
  void readAgain(queryClient, conversionPlacesKey);
  return readAgain(queryClient, conversionsKey);
}

type PlaceName = Pick<ConversionPlace, 'kind' | 'name'>;

/**
 * The read a form of `place` opens on where its save sends the place's lines back, or `undefined`
 * where no form does: a preset's sends only what was changed in it.
 */
function formCopyKey({ kind, name }: PlaceName): readonly unknown[] | undefined {
  switch (kind) {
    case ROUTE_KIND:
      return conversationRoutesKey;
    case AGENT_KIND:
      return agentTemplateKey(name);
    default:
      return undefined;
  }
}

/**
 * Read again what a save of the lines of `place` changes: the places, and the copy the place's
 * own form opens on. A copy no screen shows leaves the cache, since a form opened on it would
 * save the old lines over the new ones. Settles with the places.
 */
export function readAgainAfterLinesWrite(
  queryClient: QueryClient,
  place: PlaceName,
): Promise<void> {
  const queryKey = formCopyKey(place);
  if (queryKey !== undefined) {
    queryClient.removeQueries({ queryKey, type: 'inactive' });
    void readAgain(queryClient, queryKey);
  }
  return readAgain(queryClient, conversionPlacesKey);
}
