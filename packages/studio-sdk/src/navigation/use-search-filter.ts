import { type RefObject, useCallback, useRef } from 'react';

import type { RouteSearch, RouteToken } from './types';
import { type SearchCommitParams, useSearchCommit, useSearchDraft } from './use-search-commit';

/** The route tokens whose search keeps a filter box's text in `q`. */
export type SearchedRouteToken = {
  [T in RouteToken]: 'q' extends keyof RouteSearch<T> ? T : never;
}[RouteToken];

export interface SearchFilterParams<T extends SearchedRouteToken> extends Pick<
  SearchCommitParams<T>,
  'token' | 'searchLabel' | 'containerMissingError'
> {
  /** The page's search: a commit writes its `q` and keeps the rest. */
  readonly search: RouteSearch<T>;
}

export interface SearchFilter {
  /** The element the commit listener binds on; it holds the search box. */
  readonly containerRef: RefObject<HTMLDivElement | null>;
  /** The text of the box, committed or not. */
  readonly query: string;
  readonly setQuery: (query: string) => void;
}

/** The filter box of a page whose text is kept in `?q=`: its draft and its commit. */
export function useSearchFilter<T extends SearchedRouteToken>({
  token,
  search,
  searchLabel,
  containerMissingError,
}: SearchFilterParams<T>): SearchFilter {
  const committedValue = search.q ?? '';
  const [query, setQuery] = useSearchDraft(committedValue);
  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback(
    (q: string | undefined): RouteSearch<T> => ({ ...search, q }),
    [search],
  );
  useSearchCommit({
    token,
    containerRef,
    searchLabel,
    committedValue,
    draft: query,
    buildSearch,
    containerMissingError,
  });
  return { containerRef, query, setQuery };
}
