/**
 * The tools master list's three reads merged into the per-tool view model: the flat
 * tool names, each tool's native tags + declared visibility, and the tool_meta overlay
 * (folder tree + per-tool display name / tags / folder / visibility). A tags OR overlay
 * read's opening failure never takes down browsing — the merged view still renders from
 * whatever loaded, under a loud notice surfaced through `sideReadError`. A failed re-read
 * keeps what was read; the screen's line says it through `reads`.
 */
import {
  type Folder,
  type RefreshableRead,
  toFolders,
  toolMetaKey,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { toolsListKey, toolTagsKey } from './keys';
import { buildToolViews, type ToolView } from './toolView';

export interface ToolCatalog {
  readonly toolsPending: boolean;
  readonly toolsError: unknown;
  readonly onRetryTools: () => void;
  readonly folders: Folder[];
  readonly allViews: ToolView[];
  /** The overlay read has landed and is current. An overlay write is offered only then:
   *  a merge-patch seeded from an unread overlay would overwrite its stored values. */
  readonly overlayLoaded: boolean;
  /** A tags/overlay side-read's opening failure, or `null` — browsing survives it. */
  readonly sideReadError: unknown;
  readonly onRetrySideRead: () => void;
  /** The three reads, for the screen's line of a failed re-read. */
  readonly reads: readonly RefreshableRead[];
}

export function useToolCatalog(): ToolCatalog {
  const api = useApi();
  const toolsQuery = useQuery({ queryKey: toolsListKey, queryFn: () => api.listTools() });
  const tagsQuery = useQuery({ queryKey: toolTagsKey, queryFn: () => api.listToolTags() });
  const metaQuery = useQuery({ queryKey: toolMetaKey, queryFn: () => api.listToolMeta() });

  const overlayRows = metaQuery.data?.meta ?? [];
  const folders = toFolders(metaQuery.data?.folders ?? []);
  const allViews = buildToolViews(toolsQuery.data ?? [], tagsQuery.data ?? [], overlayRows);
  const sideReadError = tagsQuery.isLoadingError
    ? tagsQuery.error
    : metaQuery.isLoadingError
      ? metaQuery.error
      : null;

  return {
    toolsPending: toolsQuery.isPending,
    toolsError: toolsQuery.isLoadingError ? toolsQuery.error : null,
    onRetryTools: () => void toolsQuery.refetch(),
    folders,
    allViews,
    overlayLoaded: metaQuery.isSuccess,
    sideReadError,
    onRetrySideRead: () => {
      if (tagsQuery.isLoadingError) void tagsQuery.refetch();
      if (metaQuery.isLoadingError) void metaQuery.refetch();
    },
    reads: [toolsQuery, tagsQuery, metaQuery],
  };
}
