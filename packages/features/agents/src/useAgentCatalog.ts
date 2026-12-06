/**
 * The reads behind the agents explorer and their memoised derivations.
 *
 * Reads: the agents list (`listAgents`, load-bearing — the server returns what the
 * caller may read) and the overlay (`listToolMeta`, the folders). Derives the explorer
 * entries, the full folder tree, the tree as this screen draws it (`foldersForView`)
 * and each entry's folder and tags — each memoised on its reads, so a re-render costs
 * nothing and a change one linear pass.
 */
import type { AgentListing, ToolMetaOverlay } from '@tai42/api-client';
import {
  type Folder,
  type FoldersChanged,
  foldersForView,
  toFolders,
  toolMetaKey,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { agentEntries, type AgentEntry } from './agent-entries';
import { agentsListKey } from './keys';

export interface AgentCatalog {
  readonly agentsQuery: UseQueryResult<AgentListing>;
  readonly metaQuery: UseQueryResult<ToolMetaOverlay>;
  readonly entries: readonly AgentEntry[];
  /** The FULL tree. */
  readonly allFolders: readonly Folder[];
  /** The tree as this screen draws it. */
  readonly folders: readonly Folder[];
  readonly folderIdByName: ReadonlyMap<string, string | null>;
  /** Each entry's overlay tags — what the explorer's tag chips filter on. */
  readonly tagsByName: ReadonlyMap<string, readonly string[]>;
  /** The overlay has been read, so the folders and each entry's folder are known. */
  readonly overlayLoaded: boolean;
  readonly onFoldersChanged: FoldersChanged;
}

export function useAgentCatalog(): AgentCatalog {
  const api = useApi();
  const queryClient = useQueryClient();

  const agentsQuery = useQuery({ queryKey: agentsListKey, queryFn: () => api.listAgents() });
  const metaQuery = useQuery({ queryKey: toolMetaKey, queryFn: () => api.listToolMeta() });

  const onFoldersChanged = useCallback(
    () => queryClient.invalidateQueries({ queryKey: toolMetaKey }),
    [queryClient],
  );

  const entries = useMemo(() => agentEntries(agentsQuery.data?.items ?? []), [agentsQuery.data]);

  const allFolders = useMemo(() => toFolders(metaQuery.data?.folders ?? []), [metaQuery.data]);
  const folders = useMemo(
    () =>
      foldersForView(
        allFolders,
        metaQuery.data?.meta ?? [],
        new Set(entries.map((entry) => entry.name)),
      ),
    [allFolders, metaQuery.data, entries],
  );
  const folderIdByName = useMemo(
    () => new Map((metaQuery.data?.meta ?? []).map((row) => [row.tool_name, row.folder_id])),
    [metaQuery.data],
  );
  const tagsByName = useMemo(
    () => new Map((metaQuery.data?.meta ?? []).map((row) => [row.tool_name, row.tags])),
    [metaQuery.data],
  );

  return {
    agentsQuery,
    metaQuery,
    entries,
    allFolders,
    folders,
    folderIdByName,
    tagsByName,
    overlayLoaded: metaQuery.data !== undefined,
    onFoldersChanged,
  };
}
