/**
 * The agents explorer: ONE `ExplorerView` over the caller's agent templates, on the one
 * organization tree drawn for this screen's population — a folder shows when its subtree
 * holds one of these entries or holds nothing at all. Each entry sits in the folder its
 * overlay row files it in. The reads and their derivations come in as the page's one
 * `useAgentCatalog` read.
 *
 * An opening read that failed walls its place; a read with data keeps it. A failed re-read
 * of the list, the overlay or the limits — the reads this feature's writes invalidate — is
 * said once above the content; a failed re-read of the kinds changes nothing. An overlay
 * that never loaded is said loudly above a list that stays usable. Once the overlay is
 * loaded, every folder carries the shared folder actions, each shown only where the caller
 * may make that write.
 *
 * The filter is the URL-backed one `useAgentsFilter` builds: the kind and visibility
 * selects narrow the entries the explorer receives, and the explorer's own search and tag
 * chips narrow them further. A folder the selects emptied says that nothing matches, as one
 * the search emptied does. Filtering is one linear pass over the entries. With no
 * template at all the explorer draws its empty state above the folders, which keep their
 * actions; it invites to create one only where the caller may.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ExplorerView,
  FolderActionsMenu,
  type RouteSearch,
  Skeleton,
  useAppNavigate,
  useCanWrite,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, useMemo, useState } from 'react';

import type { AgentEntry } from './agent-entries';
import { agentColumns, AgentEntryCard, AgentEntryCells } from './AgentEntryView';
import { AgentsFilterSelects } from './AgentsFilterSelects';
import { useCanCreateAgent } from './create-agent-access';
import type { AgentCatalog } from './useAgentCatalog';
import { useAgentsFilter } from './useAgentsFilter';

/** The explorer's persisted list/card view key. */
const AGENTS_VIEW_SURFACE = 'agents';

const EMPTY_TITLE = 'No agents yet.';
const EMPTY_INVITE = 'Create one to open sessions from it.';

const NO_MATCH_TITLE = 'No agents match these filters.';

interface AgentExplorerProps {
  readonly catalog: AgentCatalog;
  /** The page's committed filter. */
  readonly search: RouteSearch<'agents'>;
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}

/** The list read's loading and failure states, then the explorer over its entries. */
export function AgentExplorer(props: AgentExplorerProps): ReactNode {
  const { agentsQuery } = props.catalog;
  if (agentsQuery.isPending) {
    return (
      <div className="tai-stack" data-testid="agents-loading">
        {[0, 1, 2].map((row) => (
          <Card key={row}>
            <Skeleton width="40%" height={18} />
          </Card>
        ))}
      </div>
    );
  }
  if (agentsQuery.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(agentsQuery.error)}
        onRetry={() => void agentsQuery.refetch()}
      />
    );
  }
  return <LoadedAgentExplorer {...props} />;
}

/** Opens the editor of a new agent. */
export function NewAgentButton(): ReactNode {
  const navigate = useAppNavigate();
  return (
    <Button
      type="button"
      variant="primary"
      onClick={() => {
        navigate('agents', { create: true });
      }}
    >
      New agent
    </Button>
  );
}

/** The explorer over a loaded list, with its URL-backed filter. */
function LoadedAgentExplorer({ catalog, search, lineEnds }: AgentExplorerProps): ReactNode {
  const navigate = useAppNavigate();
  const canOpenSession = useCanWrite(apiRoutes.post_api_sessions.path);
  const canCreate = useCanCreateAgent();
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const {
    metaQuery,
    entries,
    allFolders,
    folders,
    folderIdByName,
    tagsByName,
    overlayLoaded,
    onFoldersChanged,
  } = catalog;

  const {
    containerRef,
    matchesSelects,
    setKind,
    setVisibility,
    clear,
    search: nameSearch,
    tags,
  } = useAgentsFilter(search, tagsByName, overlayLoaded);
  const shown = useMemo(() => entries.filter(matchesSelects), [entries, matchesSelects]);
  const holdsAgents = useMemo(
    () => entries.some((entry) => (folderIdByName.get(entry.name) ?? null) === currentFolderId),
    [entries, folderIdByName, currentFolderId],
  );
  const clearFilters = (
    <Button type="button" onClick={clear}>
      Clear filters
    </Button>
  );
  const noMatch = { title: NO_MATCH_TITLE, action: clearFilters };

  return (
    <div className="tai-stack" ref={containerRef}>
      {metaQuery.isLoadingError ? (
        // Without the overlay the folders are unknown, so every agent shows at the root.
        <ErrorState
          message={`Folders could not be loaded: ${errorMessage(metaQuery.error)}`}
          onRetry={() => void metaQuery.refetch()}
        />
      ) : null}
      {entries.length === 0 ? null : (
        <AgentsFilterSelects
          kind={search.kind}
          visibility={search.visibility}
          onKindChange={setKind}
          onVisibilityChange={setVisibility}
        />
      )}
      {entries.length > 0 && shown.length === 0 ? (
        <Card>
          <EmptyState {...noMatch} />
        </Card>
      ) : (
        <ExplorerView<AgentEntry>
          items={shown}
          getItemKey={(entry) => entry.name}
          getFolderId={(entry) => folderIdByName.get(entry.name) ?? null}
          folders={folders}
          currentFolderId={currentFolderId}
          onNavigate={setCurrentFolderId}
          rootLabel="All agents"
          viewSurface={AGENTS_VIEW_SURFACE}
          label="Agents"
          columns={agentColumns(canOpenSession)}
          renderRow={(entry) => <AgentEntryCells entry={entry} canOpenSession={canOpenSession} />}
          renderCard={(entry) => <AgentEntryCard entry={entry} canOpenSession={canOpenSession} />}
          onOpenItem={(entry) => {
            navigate('agents', { agent: entry.name });
          }}
          renderFolderActions={
            overlayLoaded
              ? (folder) => (
                  <FolderActionsMenu
                    folder={folder}
                    folders={allFolders}
                    onFoldersChanged={onFoldersChanged}
                    lineEnds={lineEnds}
                  />
                )
              : undefined
          }
          search={nameSearch}
          tags={tags}
          emptyStates={{
            empty: canCreate
              ? { title: `${EMPTY_TITLE} ${EMPTY_INVITE}`, action: <NewAgentButton /> }
              : { title: EMPTY_TITLE },
            emptyFolder: holdsAgents ? noMatch : { title: 'This folder is empty' },
            noMatch,
          }}
        />
      )}
    </div>
  );
}
