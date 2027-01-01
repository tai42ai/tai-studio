/**
 * The Apps tab's search by name, kept in `?q=`: written on Enter or an edited blur of the box,
 * while the list follows the box as it is typed in.
 */
import {
  matchesSearch,
  type RouteSearch,
  useAppNavigate,
  useSearchCommit,
  useSearchDraft,
} from '@tai42/studio-sdk';
import { type RefObject, useCallback, useRef } from 'react';

/** The search box's accessible name; the commit listener finds the box by it. */
export const APPS_SEARCH_LABEL = 'Search apps by name';

export interface AppsFilter {
  /** The element the commit listener binds on; it holds the search box. */
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly query: string;
  readonly setQuery: (query: string) => void;
  readonly matches: (app: { readonly name: string }) => boolean;
  readonly clear: () => void;
}

export function useAppsFilter(search: RouteSearch<'agents'>): AppsFilter {
  const navigate = useAppNavigate();
  const { q: committedValue = '' } = search;
  const [query, setQuery] = useSearchDraft(committedValue);
  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback(
    (q: string | undefined): RouteSearch<'agents'> => ({ ...search, q }),
    [search],
  );
  useSearchCommit({
    token: 'agents',
    containerRef,
    searchLabel: APPS_SEARCH_LABEL,
    committedValue,
    draft: query,
    buildSearch,
    containerMissingError: 'The apps’ search row did not attach.',
  });
  return {
    containerRef,
    query,
    setQuery,
    matches: ({ name }) => matchesSearch(query, name),
    clear: () => {
      setQuery('');
      navigate('agents', { tab: 'apps' });
    },
  };
}
