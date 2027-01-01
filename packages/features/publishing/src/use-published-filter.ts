/**
 * The filters of the published list, kept in the address: the kind in `?kind=`, and the name in
 * `?q=`, written on Enter or an edited blur of the search box. The list follows the box as it is
 * typed in.
 */
import type { PublicationEntry } from '@tai42/api-client';
import {
  isBlankSearch,
  matchesSearch,
  type RouteSearch,
  useAppNavigate,
  useSearchCommit,
  useSearchDraft,
} from '@tai42/studio-sdk';
import { type RefObject, useCallback, useRef } from 'react';

/** The search box's accessible name; the commit listener finds the box by it. */
export const PUBLISHED_SEARCH_LABEL = 'Search publications by name';

export interface PublishedFilter {
  /** The element the commit listener binds on; it holds the search box. */
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly kind: string | undefined;
  readonly setKind: (kind: string | undefined) => void;
  readonly query: string;
  readonly setQuery: (query: string) => void;
  readonly isFiltered: boolean;
  readonly matches: (publication: PublicationEntry) => boolean;
  readonly clear: () => void;
}

export function usePublishedFilter(search: RouteSearch<'publishing'>): PublishedFilter {
  const navigate = useAppNavigate();
  const { kind, q: committedValue = '' } = search;
  const [query, setQuery] = useSearchDraft(committedValue);
  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback(
    (q: string | undefined): RouteSearch<'publishing'> => ({ ...search, q }),
    [search],
  );
  useSearchCommit({
    token: 'publishing',
    containerRef,
    searchLabel: PUBLISHED_SEARCH_LABEL,
    committedValue,
    draft: query,
    buildSearch,
    containerMissingError: 'The published list’s filter row did not attach.',
  });
  return {
    containerRef,
    kind,
    setKind: (next) => {
      navigate('publishing', { ...search, kind: next });
    },
    query,
    setQuery,
    isFiltered: kind !== undefined || !isBlankSearch(query),
    matches: (publication) =>
      (kind === undefined || publication.kind === kind) && matchesSearch(query, publication.name),
    clear: () => {
      setQuery('');
      navigate('publishing', {});
    },
  };
}
