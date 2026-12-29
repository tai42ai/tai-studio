/**
 * The paginated read of everything the caller owns, of one kind or of every kind. Each later
 * page starts after the `next` of the page before.
 */
import type { MyThing, MyThingKind, MyThingsPage, TeamThingCursor } from '@tai42/api-client';
import { myThingsKey, useApi } from '@tai42/studio-sdk';
import {
  type InfiniteData,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

export interface MyThingsRead {
  readonly query: UseInfiniteQueryResult<InfiniteData<MyThingsPage>>;
  /** Every registered kind, or none while no page is held. */
  readonly kinds: readonly MyThingKind[];
  readonly things: readonly MyThing[];
}

export function useMyThings(kind: string | undefined): MyThingsRead {
  const api = useApi();
  const query = useInfiniteQuery({
    queryKey: kind === undefined ? myThingsKey : [...myThingsKey, kind],
    queryFn: ({ pageParam, signal }) =>
      api.listMyThings({ kind, after_kind: pageParam?.kind, after_name: pageParam?.name }, signal),
    initialPageParam: null as TeamThingCursor | null,
    getNextPageParam: (page) => page.next ?? undefined,
  });
  const pages = query.data?.pages ?? [];
  return {
    query,
    kinds: pages[0]?.kinds ?? [],
    things: pages.flatMap((page) => page.items),
  };
}
