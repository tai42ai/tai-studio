/**
 * A read a form opens on. The form waits for the copy its own opening brings: one an earlier
 * screen left in the cache is not shown as current. Once that copy has landed it stays through
 * every later read, landed or failed, also where the form asks for another and comes back to it.
 */
import { errorMessage, type RefreshableRead } from '@tai42/studio-sdk';
import { hashKey, type QueryFunctionContext, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

export interface OpeningReadOptions<T> {
  readonly queryKey: readonly unknown[];
  readonly queryFn: (context: Pick<QueryFunctionContext, 'signal'>) => Promise<T>;
  readonly enabled?: boolean;
}

export type OpeningRead<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string; readonly retry: () => void }
  | { readonly status: 'landed'; readonly data: T; readonly read: RefreshableRead };

export function useOpeningRead<T>(options: OpeningReadOptions<T>): OpeningRead<T> {
  const read = useQuery(options);
  const key = hashKey(options.queryKey);
  const [landed, setLanded] = useState<ReadonlySet<string>>(new Set());
  const landsNow = read.isSuccess && read.isFetchedAfterMount;
  if (landsNow && !landed.has(key)) setLanded(new Set([...landed, key]));

  if (read.data !== undefined && (landsNow || landed.has(key))) {
    return { status: 'landed', data: read.data, read };
  }
  if (read.isError && !read.isFetching) {
    return {
      status: 'failed',
      message: errorMessage(read.error),
      retry: () => void read.refetch(),
    };
  }
  return { status: 'loading' };
}

/** The reads whose failed re-read the form's head says: those it shows a copy of. */
export function refreshableReads(reads: readonly OpeningRead<unknown>[]): RefreshableRead[] {
  return reads.flatMap((read) => (read.status === 'landed' ? [read.read] : []));
}
