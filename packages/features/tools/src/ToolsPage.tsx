/**
 * Tools page — the flagship surface. The master list comes from `api.listTools`,
 * merged with each tool's native tags + plugin-declared visibility
 * (`api.listToolTags`) and the tool_meta overlay (`api.listToolMeta`, the folder
 * tree + per-tool display name / user tags / folder / tri-state visibility). Every
 * tool renders its `display_name ?? name`, keeps its real name visible (monospace,
 * secondary) so it stays identifiable, and is OR-filtered by its MERGED tags
 * (native ∪ overlay). Selecting a name sets the `tool` search param (shell-owned
 * routing via `AppLink`), which drives the run panel and the extension-combo editor.
 *
 * FOLDERS: the list is a `ExplorerView` current-directory explorer — a breadcrumb,
 * the current folder's subfolders as first-class rows/cards above the tools filed
 * there (unfiled tools live at the root), tag chips, and a list/card toggle. The
 * current folder is local view state; the tree is entity-backed by the overlay; the
 * tag selection lives in the `?tags=` search param.
 *
 * HIDDEN: a tool whose EFFECTIVE visibility is hidden (`overlay.hidden ?? plugin
 * declaration`) is excluded from the list outright — there is no screen affordance
 * to reveal it. Unhiding is a CLI/API operation (`tai tool-meta … --visibility
 * shown`, which writes `overlay.hidden = false`); once shown, the tool appears and
 * whoever may edit it does so through the per-tool edit dialog. Hiding is a visibility
 * choice, never a security boundary — a hidden tool stays callable on the server.
 *
 * Server state flows through TanStack Query: loading → `Skeleton`, empty →
 * `EmptyState`, error → a loud `ErrorState`. A tags OR overlay read failure never
 * takes down browsing — the flat list survives under a loud notice. An overlay or
 * extension write refused once its dialog is gone is said under the page's header.
 *
 * LAYOUT is a design-system master/detail split. Below 1024
 * (`useBreakpoint().isSinglePane`) exactly one pane shows, driven by `data-pane`.
 * Selecting a tool moves focus to the detail heading; Back returns focus to the list.
 */
import type { ToolMetaPatch } from '@tai42/api-client';
import {
  ArrowLeftIcon,
  Button,
  Card,
  type CreateFolder,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  FolderActionsMenu,
  type FoldersChanged,
  isFullProjection,
  PageHeader,
  type PageProps,
  type RouteSearch,
  Skeleton,
  Stack,
  toolMetaKey,
  useApi,
  useAppNavigate,
  useBreakpoint,
  useCapabilities,
  useCreateFolder,
  useDetailFocus,
  useOpenDialog,
  useReloadToolDisplayNames,
  useReportToolMetaRefusal,
  useSearchCommit,
  useSearchDraft,
  useToolEditAccess,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type Ref, useCallback, useRef, useState } from 'react';

import { RunPanel } from './RunPanel';
import { ToolAdminCard } from './ToolAdminCard';
import { SEARCH_LABEL, ToolExplorer } from './ToolExplorer';
import { ToolExtensionsCard } from './ToolExtensionsCard';
import { toolLinkSelector } from './ToolItem';
import { ToolMetaEditDialog } from './ToolMetaEditDialog';
import type { ToolView } from './toolView';
import { type ToolCatalog, useToolCatalog } from './useToolCatalog';

function ToolList({
  catalog,
  onFoldersChanged,
  selected,
  selectedTags,
  committedQuery,
  onEdit,
  lineEnds,
}: {
  readonly catalog: ToolCatalog;
  /** Re-reads the overlay after a folder write. */
  readonly onFoldersChanged: FoldersChanged;
  readonly selected: string | undefined;
  readonly selectedTags: readonly string[];
  /** The committed `?q=` value from the URL (`''` when the param is absent). */
  readonly committedQuery: string;
  readonly onEdit: (view: ToolView) => void;
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  // The per-tool edit is its owner's (a tool nobody owns: whoever reaches the write), and
  // needs its own route and a live tool_meta store: once the store is known off (the
  // kind-status table, or any overlay write's 501 anywhere in the app) the edit is
  // withdrawn — a write it can only refuse is never offered. It also waits for the overlay
  // read: the dialog seeds from the tool's overlay row, so an edit opened before that row
  // is read would save blanks over the stored values.
  const mayEdit = useToolEditAccess();
  const canEdit = (view: ToolView): boolean => catalog.overlayLoaded && mayEdit(view.owner);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);

  // The live search box holds a local draft; the committed `?q=` is written only on an
  // explicit commit (Enter / an edited blur), never per keystroke. A query arriving from
  // the URL (deep-link, back/forward) re-seeds the box.
  const [query, setQuery] = useSearchDraft(committedQuery);

  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback(
    (q: string | undefined): RouteSearch<'tools'> => ({
      tool: selected,
      tags: selectedTags.length > 0 ? [...selectedTags] : undefined,
      q,
    }),
    [selected, selectedTags],
  );
  useSearchCommit({
    token: 'tools',
    containerRef,
    searchLabel: SEARCH_LABEL,
    committedValue: committedQuery,
    draft: query,
    buildSearch,
    containerMissingError: 'Tools list container ref did not attach.',
  });

  // The live trimmed draft carried into every intra-page navigation (undefined when
  // empty): a click during an uncommitted edit cannot drop the filter, since the draft
  // re-renders each keystroke so this value and the click's navigation always agree.
  const preserveQuery = query.trim() === '' ? undefined : query.trim();

  let body: ReactNode;
  if (catalog.toolsPending) {
    body = (
      <div className="tai-stack tai-stack-2">
        <Skeleton height={32} />
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  } else if (catalog.toolsError !== null) {
    body = <ErrorState message={errorMessage(catalog.toolsError)} onRetry={catalog.onRetryTools} />;
  } else {
    body = (
      <ToolExplorer
        allViews={catalog.allViews}
        folders={catalog.folders}
        sideReadError={catalog.sideReadError}
        onRetrySideRead={catalog.onRetrySideRead}
        selected={selected}
        selectedTags={selectedTags}
        preserveQuery={preserveQuery}
        canEdit={canEdit}
        currentFolderId={currentFolderId}
        onNavigateFolder={setCurrentFolderId}
        query={query}
        onQueryChange={setQuery}
        onEdit={onEdit}
        // Each folder carries Rename, Move and Delete once the overlay read has loaded,
        // each shown only where the caller may make that write; a reader never sees an
        // action it can only be refused.
        renderFolderActions={
          catalog.overlayLoaded
            ? (folder) => (
                <FolderActionsMenu
                  folder={folder}
                  folders={catalog.folders}
                  onFoldersChanged={onFoldersChanged}
                  lineEnds={lineEnds}
                />
              )
            : undefined
        }
      />
    );
  }

  return (
    <div className="tai-stack" ref={containerRef}>
      {body}
    </div>
  );
}

/** The detail pane: a Back control on a single pane, then the run panel + extensions
 * card for the selected tool, or the "no tool" / "not available" empty states. */
function ToolDetailPane({
  selected,
  selectionAvailable,
  showBack,
  onBack,
  detailHeadingRef,
  lineEnds,
}: {
  readonly selected: string | undefined;
  readonly selectionAvailable: boolean;
  readonly showBack: boolean;
  readonly onBack: () => void;
  readonly detailHeadingRef: Ref<HTMLHeadingElement>;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  return (
    <Stack gap={6} className="tai-split-detail">
      {showBack ? (
        <div>
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeftIcon />
            Back
          </Button>
        </div>
      ) : null}

      {selected === undefined ? (
        <Card>
          <EmptyState
            title="No tool selected"
            description="Choose a tool from the list to configure and run it."
          />
        </Card>
      ) : !selectionAvailable ? (
        <Card>
          <EmptyState
            title="Tool not available"
            description="This tool is outside your access. Choose a tool from the list to configure and run it."
          />
        </Card>
      ) : (
        <>
          <Card>
            <Stack>
              <h2 className="tai-section-title tai-mono" tabIndex={-1} ref={detailHeadingRef}>
                {selected}
              </h2>
              <RunPanel key={selected} toolName={selected} />
            </Stack>
          </Card>
          <Card>
            <ToolExtensionsCard key={selected} tool={selected} lineEnds={lineEnds} />
          </Card>
        </>
      )}
    </Stack>
  );
}

/** The edit dialog of one tool's overlay, with its save. */
function EditToolDialog({
  tool,
  catalog,
  onCreateFolder,
  onFailed,
  onClose,
}: {
  readonly tool: ToolView;
  readonly catalog: ToolCatalog;
  readonly onCreateFolder: CreateFolder | undefined;
  /** Told a refused write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const reloadDisplayNames = useReloadToolDisplayNames();
  // A not-configured refusal withdraws every overlay write app-wide; the open dialog
  // stays to show the off note.
  const reportRefusal = useReportToolMetaRefusal();
  const upsert = useMutation({
    mutationFn: (patch: ToolMetaPatch) => api.upsertToolMeta(tool.name, patch),
    onSuccess: async () => {
      // The edit may have changed a display name; refresh the SDK-level overlay so
      // every tool picker across the app re-labels alongside this list.
      reloadDisplayNames();
      // The next dialog seeds from the overlay read, so this one closes once that holds the save.
      await queryClient.invalidateQueries({ queryKey: toolMetaKey });
      onClose();
    },
    onError: (error) => {
      reportRefusal(error);
      onFailed({
        error,
        scope: 'edit tool details',
        about: `edit the details of tool ${tool.name}`,
      });
    },
  });
  return (
    <ToolMetaEditDialog
      tool={tool}
      folders={catalog.folders}
      catalogReads={catalog.reads}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onCreateFolder={onCreateFolder}
      onSubmit={upsert.mutate}
      saving={upsert.isPending}
      writeError={upsert.error}
    />
  );
}

export function ToolsPage({ search }: PageProps<'tools'>): ReactNode {
  const selected = search.tool;
  const selectedTags = search.tags ?? [];
  const queryClient = useQueryClient();
  const { state } = useCapabilities();
  const navigate = useAppNavigate();
  const { isSinglePane } = useBreakpoint();

  // One catalog read for the page: the list and the edit dialog draw the same live tree,
  // so a folder created from the dialog's own picker appears in it at once.
  const catalog = useToolCatalog();
  // The tool being edited; its form seeds from the view it opened with.
  const dialogs = useOpenDialog<ToolView>();
  const { dialog: editing } = dialogs;
  const { ends: lineEnds, line: refusalLine } = useWriteLine(selected);

  const onFoldersChanged = useCallback(
    () => queryClient.invalidateQueries({ queryKey: toolMetaKey }),
    [queryClient],
  );
  const createFolder = useCreateFolder(onFoldersChanged);

  const { listRef, detailRef } = useDetailFocus(selected, toolLinkSelector);

  const selectionAvailable =
    selected === undefined ||
    state.status !== 'ready' ||
    isFullProjection(state.projection) ||
    state.projection.tools.includes(selected);

  const pane = selected !== undefined ? 'detail' : 'list';
  const showBack = isSinglePane && selected !== undefined;

  const clearSelection = (): void => {
    navigate('tools', {
      tool: undefined,
      tags: selectedTags.length > 0 ? [...selectedTags] : undefined,
      q: search.q?.trim() ? search.q.trim() : undefined,
    });
  };

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Capabilities" title="Tools" />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}

      <FailedRefreshBoundary noun="tools" reads={catalog.reads}>
        <div className="tai-split" data-pane={pane}>
          <Card className="tai-split-list" ref={listRef}>
            <Stack>
              <h2 className="tai-card-title">All tools</h2>
              <ToolList
                catalog={catalog}
                onFoldersChanged={onFoldersChanged}
                selected={selected}
                selectedTags={selectedTags}
                committedQuery={search.q ?? ''}
                onEdit={(view) => {
                  lineEnds.opened();
                  dialogs.open(view);
                }}
                lineEnds={lineEnds}
              />
            </Stack>
          </Card>

          <ToolDetailPane
            selected={selected}
            selectionAvailable={selectionAvailable}
            showBack={showBack}
            onBack={clearSelection}
            detailHeadingRef={detailRef}
            lineEnds={lineEnds}
          />
        </div>

        <ToolAdminCard />

        {editing !== null ? (
          <EditToolDialog
            key={dialogs.key}
            tool={editing}
            catalog={catalog}
            onCreateFolder={createFolder}
            onFailed={dialogs.failureOfDialogAct(editing, lineEnds.failed)}
            onClose={() => {
              dialogs.close(editing);
            }}
          />
        ) : null}
      </FailedRefreshBoundary>
    </Stack>
  );
}
