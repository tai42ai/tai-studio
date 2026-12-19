/**
 * The listing of the open directory. A listing wakes a sandbox that is down, so there it is read
 * only once the person asks; it is read by itself while the sandbox is up.
 */
import type { WorkspaceEntry, WorkspaceListing } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import type { FilesBody } from '../state/state-table';
import { workspaceFilesKey } from './workspace-files-key';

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
  /** List a workspace whose sandbox is down, which wakes it. */
  readonly ask: () => void;
}

function listingView(
  body: FilesBody,
  asked: boolean,
  read: UseQueryResult<WorkspaceListing>,
): ListingView {
  if (body === 'opening' || body === 'removed') return { is: body };
  if (body !== 'listing' && !asked) return { is: body };
  if (read.data !== undefined) return { is: 'listing', entries: read.data.entries };
  if (read.isPending) return { is: asked ? 'waking' : 'loading' };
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
  const [asked, setAsked] = useState(false);
  const reading = body === 'listing' || (asked && (body === 'asleep' || body === 'starting'));
  const read = useQuery({
    queryKey: [...workspaceFilesKey(sessionId), path],
    queryFn: ({ signal }) => api.listSessionDir(sessionId, path, signal),
    enabled: reading,
  });

  // The ask ends once it is answered and the record says the sandbox is up; a refusal it met
  // while the sandbox was down says nothing of the workspace now.
  const { isPending, isError, refetch } = read;
  useEffect(() => {
    if (!asked || body !== 'listing' || isPending) return;
    setAsked(false);
    if (isError) void refetch();
  }, [asked, body, isPending, isError, refetch]);

  return {
    view: listingView(body, asked, read),
    read,
    reading,
    ask: () => {
      // What was listed before the sandbox slept is not the answer.
      void queryClient.resetQueries({ queryKey: workspaceFilesKey(sessionId) });
      setAsked(true);
    },
  };
}
