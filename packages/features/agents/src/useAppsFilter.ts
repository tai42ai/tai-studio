/**
 * The Apps tab's search by name, kept in `?q=`: written on Enter or an edited blur of the box,
 * while the list follows the box as it is typed in.
 */
import {
  matchesSearch,
  type RouteSearch,
  useAppNavigate,
  useSearchFilter,
} from '@tai42/studio-sdk';
import { type RefObject } from 'react';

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
  const { query, setQuery, containerRef } = useSearchFilter({
    token: 'agents',
    search,
    searchLabel: APPS_SEARCH_LABEL,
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
