/**
 * The Connectors screen's reads. Each runs as its own query and reports its own
 * state: `loading`, `ready` (the read as last landed, and whether it is being read again),
 * `refused` (the session's projection does not reach the route, or the route answered 403)
 * or `failed`. A read is not sent until the
 * capabilities are ready, and a refused route is never sent. A re-read that fails over a
 * read already landed keeps it `ready`; each read's {@link RefreshableRead} hands that
 * failure to the line of the screen or dialog showing it.
 *
 * The agent kinds decide words alone: which connectors take the sign-in words.
 *
 * The marketplace's listings run for a session that may install alone: the uninstalled
 * listings are an administrator's. They are read page by page to the last, since which
 * listing ships a connector is a field of its row, not a filter of the search. The
 * installed rows run for the listings, which leave the installed out.
 */
import type {
  ConnectionView,
  ConnectorsResponse,
  ConnectorTypeView,
  ListedConnector,
  MarketplaceSearchPage,
} from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import {
  agentKindsKey,
  coversAnyRoute,
  installedMarketplacePluginsKey,
  isForbiddenError,
  isFullProjection,
  type RefreshableRead,
  useApi,
  useCanWrite,
  useCapabilities,
} from '@tai42/studio-sdk';
import { type InfiniteData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { type SignInKinds, signInKindsOf } from './connection-words';
import { connectableListingsKey, connectionsKey, connectorsKey } from './keys';
import { connectableListings } from './services';

export type ReadState<T> =
  | { readonly status: 'loading' }
  /** `data` is the read as last landed; `rereading` while it is being read again. */
  | { readonly status: 'ready'; readonly data: T; readonly rereading: boolean }
  | { readonly status: 'refused' }
  | { readonly status: 'failed'; readonly error: unknown; readonly retry: () => void };

/** The largest page the marketplace search serves. */
export const LISTINGS_PAGE_SIZE = 100;

type Reach = 'pending' | 'reached' | 'refused';

function useRouteReach(path: string): Reach {
  const { state } = useCapabilities();
  if (state.status !== 'ready') return 'pending';
  return isFullProjection(state.projection) || coversAnyRoute(state.projection, [path])
    ? 'reached'
    : 'refused';
}

interface QueryLike<T> {
  readonly isPending: boolean;
  readonly isError: boolean;
  /** The read failed with nothing landed to show. */
  readonly isLoadingError: boolean;
  readonly isRefetchError: boolean;
  readonly isFetching: boolean;
  readonly error: unknown;
  readonly data: T | undefined;
  readonly refetch: () => Promise<unknown>;
}

function stateOf<T>(reach: Reach, query: QueryLike<T>): ReadState<T> {
  if (reach === 'refused') return { status: 'refused' };
  if (reach === 'pending' || query.isPending) return { status: 'loading' };
  if (query.isError && isForbiddenError(query.error)) return { status: 'refused' };
  if (query.isLoadingError) {
    return {
      status: 'failed',
      error: query.error,
      retry: () => {
        void query.refetch();
      },
    };
  }
  return { status: 'ready', data: query.data as T, rereading: query.isFetching };
}

/** A read's failed re-read for a line to say; a refusal is a state of its own. */
function rereadOf(query: QueryLike<unknown>): RefreshableRead {
  return {
    isRefetchError: query.isRefetchError && !isForbiddenError(query.error),
    error: query.error,
    refetch: query.refetch,
  };
}

function mapped<S, T>(state: ReadState<S>, map: (data: S) => T): ReadState<T> {
  return state.status === 'ready'
    ? { status: 'ready', data: map(state.data), rereading: state.rereading }
    : state;
}

/** Two reads as one: `ready` once both are, and otherwise the first that is not. */
function combined<A, B, T>(
  a: ReadState<A>,
  b: ReadState<B>,
  combine: (a: A, b: B) => T,
): ReadState<T> {
  if (a.status !== 'ready') return a;
  if (b.status !== 'ready') return b;
  return {
    status: 'ready',
    data: combine(a.data, b.data),
    rereading: a.rereading || b.rereading,
  };
}

/** Every page of the marketplace search, each fetched as soon as the one before it answers. */
function useAllListings(enabled: boolean) {
  const api = useApi();
  const query = useInfiniteQuery<
    MarketplaceSearchPage,
    Error,
    InfiniteData<MarketplaceSearchPage>,
    readonly unknown[],
    number
  >({
    queryKey: connectableListingsKey,
    queryFn: ({ pageParam, signal }) =>
      api.searchMarketplace({ page: pageParam, page_size: LISTINGS_PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.page_size < last.total ? last.page + 1 : undefined,
    enabled,
  });
  const { data, hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  // `data` is a trigger of its own: a page that answers before its fetching state is
  // rendered changes nothing else here, and the walk would end on it.
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [data, hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  return query;
}

export interface ConnectionsReads {
  /** The connectors' whole answer: with them, the types, the categories and the callback URLs. */
  readonly services: ReadState<ConnectorsResponse>;
  readonly connectors: ReadState<readonly ListedConnector[]>;
  /** The types a custom connector is of. */
  readonly types: ReadState<readonly ConnectorTypeView[]>;
  /** The deployment's sign-in callback URLs, which a client registered by hand must allow. */
  readonly redirectUris: ReadState<readonly string[]>;
  readonly connections: ReadState<readonly ConnectionView[]>;
  /** The uninstalled listings that ship a connector; `refused` for a session that may not install. */
  readonly listings: ReadState<ReturnType<typeof connectableListings>>;
  /** The connectors an agent kind signs in through, each with its kinds' names. */
  readonly signInKinds: ReadState<SignInKinds>;
  /** Each read's failed re-read: the services (the connectors), the connections, the kinds, the listings. */
  readonly rereads: {
    readonly services: RefreshableRead;
    readonly connections: RefreshableRead;
    readonly signInKinds: RefreshableRead;
    readonly listings: readonly RefreshableRead[];
  };
}

/** Runs the screen's reads, each gated on the route it calls. */
export function useConnectionsReads(): ConnectionsReads {
  const api = useApi();
  const connectorsReach = useRouteReach(apiRoutes.get_api_connectors.path);
  const connectionsReach = useRouteReach(apiRoutes.get_api_connections.path);
  const kindsReach = useRouteReach(apiRoutes.get_api_agent_kinds.path);
  const canInstall = useCanWrite(apiRoutes.post_api_marketplace_install.path);
  const searchReach = useRouteReach(apiRoutes.get_api_marketplace_search.path);
  const installedReach = useRouteReach(apiRoutes.get_api_marketplace_installed.path);
  const listingsReach: Reach =
    searchReach === 'pending' || installedReach === 'pending'
      ? 'pending'
      : canInstall && searchReach === 'reached' && installedReach === 'reached'
        ? 'reached'
        : 'refused';

  const connectors = useQuery({
    queryKey: connectorsKey,
    queryFn: ({ signal }) => api.listConnectors(signal),
    enabled: connectorsReach === 'reached',
  });
  const connections = useQuery({
    queryKey: connectionsKey,
    queryFn: ({ signal }) => api.listConnections(signal),
    enabled: connectionsReach === 'reached',
  });
  const kinds = useQuery({
    queryKey: agentKindsKey,
    queryFn: ({ signal }) => api.listAgentKinds(signal),
    enabled: kindsReach === 'reached',
  });
  const installed = useQuery({
    queryKey: installedMarketplacePluginsKey,
    queryFn: ({ signal }) => api.listInstalledMarketplacePlugins(signal),
    enabled: listingsReach === 'reached',
  });
  const listings = useAllListings(listingsReach === 'reached');

  // Pages that stop short of the last listing are no list to show: until the walk reaches it
  // the read is loading or failed, a retry's included, as the opening read is.
  const short = listings.hasNextPage;
  const pages = {
    ...listings,
    isPending: listings.isPending || (short && (listings.isFetching || !listings.isError)),
    isLoadingError: listings.isLoadingError || (short && listings.isError),
    isRefetchError: listings.isRefetchError && !short,
  };

  const services = stateOf(connectorsReach, connectors);
  return {
    services,
    connectors: mapped(services, (data) => data.connectors),
    types: mapped(services, (data) => data.types),
    redirectUris: mapped(services, (data) => data.redirect_uris),
    connections: mapped(stateOf(connectionsReach, connections), (data) => data.items),
    listings: combined(
      stateOf(listingsReach, installed),
      stateOf(listingsReach, pages),
      (rows, found) =>
        connectableListings(
          found.pages.flatMap((page) => page.listings),
          new Set(rows.installed.map((row) => row.ref)),
        ),
    ),
    signInKinds: mapped(stateOf(kindsReach, kinds), (data) => signInKindsOf(data.items)),
    rereads: {
      services: rereadOf(connectors),
      connections: rereadOf(connections),
      signInKinds: rereadOf(kinds),
      listings: [rereadOf(installed), rereadOf(pages)],
    },
  };
}
