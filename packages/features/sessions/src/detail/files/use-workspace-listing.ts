/**
 * The listing of the open directory. A listing wakes a sandbox that is down, so there each is read
 * once, as the person asks; it is read by itself only as a directory opens while the sandbox is up.
 */
import type { WorkspaceEntry, WorkspaceListing } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { workspaceFilesKey } from '../../keys';
import type { FilesBody } from '../state/state-table';

/** A sandbox that is down, which a listing brings up. */
type DownBody = Extract<FilesBody, 'asleep' | 'off'>;

/** The state's own body, or how far the reading of the listing came. */
export type ListingView =
  | { readonly is: Exclude<FilesBody, 'listing'> | 'loading' | 'waking' }
  | { readonly is: 'failed'; readonly error: Error }
  | { readonly is: 'listing'; readonly entries: readonly WorkspaceEntry[] };

export interface WorkspaceListingRead {
  readonly view: ListingView;
  readonly read: UseQueryResult<WorkspaceListing>;
  /** Whether the directory is being listed: where not, no read is sent. */
  readonly reading: boolean;
  /** List a workspace whose sandbox is down, which brings it up. */
  readonly ask: (from: DownBody) => void;
}

function listingView(
  body: FilesBody,
  askedFrom: DownBody | null,
  read: UseQueryResult<WorkspaceListing>,
): ListingView {
  if (body === 'opening' || body === 'removed') return { is: body };
  if (body !== 'listing' && askedFrom === null) return { is: body };
  if (read.data !== undefined) return { is: 'listing', entries: read.data.entries };
  if (read.isPending) {
    if (askedFrom === null) return { is: 'loading' };
    return { is: askedFrom === 'off' ? 'starting' : 'waking' };
  }
  // The sandbox starts again after the listing was refused.
  if (body === 'starting') return { is: 'starting' };
  return { is: 'failed', error: read.error };
}

export function useWorkspaceListing(
  sessionId: string,
  path: string,
  body: FilesBody,
): WorkspaceListingRead {
  const api = useApi();
  const queryClient = useQueryClient();
  // How the sandbox was down when the person asked; `null` while no ask stands.
  const [askedFrom, setAskedFrom] = useState<DownBody | null>(null);
  // How many asks ended on a refusal: the workspace is read again after each.
  const [refusedAsks, setRefusedAsks] = useState(0);
  const asked = askedFrom !== null;
  const up = body === 'listing';
  const reading = up || (asked && body !== 'opening' && body !== 'removed');
  const read = useQuery({
    queryKey: [...workspaceFilesKey(sessionId), path],
    queryFn: ({ signal }) => api.listSessionDir(sessionId, path, signal),
    enabled: reading,
    // The sandbox may have gone down since the record was read: a read that follows no press
    // would wake it.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // The ask ends once it is answered and the record says the sandbox is up; a refusal it met
  // while the sandbox was down says nothing of the workspace now.
  if (asked && up && !read.isPending) {
    setAskedFrom(null);
    if (read.isError) setRefusedAsks(refusedAsks + 1);
  }
  const { refetch } = read;
  useEffect(() => {
    if (refusedAsks > 0) void refetch();
  }, [refusedAsks, refetch]);

  return {
    view: listingView(body, askedFrom, read),
    read,
    reading,
    ask: (from) => {
      // What was listed before the sandbox went down is not the answer.
      void queryClient.resetQueries({ queryKey: workspaceFilesKey(sessionId) });
      setAskedFrom(from);
    },
  };
}
