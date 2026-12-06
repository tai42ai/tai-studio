/**
 * The agents explorer: ONE `ExplorerView` over the caller's agent templates, on the one
 * organization tree drawn for this screen's population — a folder shows when its subtree
 * holds one of these entries or holds nothing at all. Each entry sits in the folder its
 * overlay row files it in. The reads and their derivations come in as the page's one
 * `useAgentCatalog` read.
 *
 * The list read is load-bearing — its failure walls the list. An overlay failure is said
 * loudly above a list that stays usable. Once the overlay is loaded, every folder carries
 * the shared folder actions, each shown only where the caller may make that write.
 *
 * The filter is the URL-backed one `useAgentsFilter` builds, the same as the tools
 * screen's; filtering is one linear pass over the entries.
 */
import {
  AppLink,
  Card,
  errorMessage,
  ErrorState,
  ExplorerView,
  FolderActionsMenu,
  type RouteSearch,
  Skeleton,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import type { AgentEntry } from './agent-entries';
import { AGENT_COLUMNS, AgentEntryCard, AgentEntryCells } from './AgentEntryView';
import type { AgentCatalog } from './useAgentCatalog';
import { useAgentsFilter } from './useAgentsFilter';

/** The explorer's persisted list/card view key. */
const AGENTS_VIEW_SURFACE = 'agents';

interface AgentExplorerProps {
  readonly catalog: AgentCatalog;
  /** The page's committed filter. */
  readonly search: RouteSearch<'agents'>;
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
  if (agentsQuery.isError) {
    return (
      <ErrorState
        message={errorMessage(agentsQuery.error)}
        onRetry={() => void agentsQuery.refetch()}
      />
    );
  }
  return <LoadedAgentExplorer {...props} />;
}

/** The explorer over a loaded list, with its URL-backed filter. */
function LoadedAgentExplorer({ catalog, search }: AgentExplorerProps): ReactNode {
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

  const filter = useAgentsFilter(search, tagsByName, metaQuery.isSuccess);

  return (
    <div className="tai-stack" ref={filter.containerRef}>
      {metaQuery.isError ? (
        // Without the overlay the folders are unknown, so every agent shows at the root.
        <ErrorState
          message={`Folders could not be loaded: ${errorMessage(metaQuery.error)}`}
          onRetry={() => void metaQuery.refetch()}
        />
      ) : null}
      <ExplorerView<AgentEntry>
        items={entries}
        getItemKey={(entry) => entry.name}
        getFolderId={(entry) => folderIdByName.get(entry.name) ?? null}
        folders={folders}
        currentFolderId={currentFolderId}
        onNavigate={setCurrentFolderId}
        rootLabel="All agents"
        viewSurface={AGENTS_VIEW_SURFACE}
        label="Agents"
        columns={AGENT_COLUMNS}
        renderRow={(entry) => <AgentEntryCells entry={entry} />}
        renderCard={(entry) => <AgentEntryCard entry={entry} />}
        renderFolderActions={
          overlayLoaded
            ? (folder) => (
                <FolderActionsMenu
                  folder={folder}
                  folders={allFolders}
                  onFoldersChanged={onFoldersChanged}
                />
              )
            : undefined
        }
        search={filter.search}
        tags={filter.tags}
        emptyStates={{
          empty: {
            title: 'No agents registered',
            description:
              'Agents come from installed agent plugins — install one from the marketplace to run it here.',
            action: (
              <AppLink
                to="marketplace"
                search={{ kind: 'agent' }}
                className="tai-btn tai-btn-secondary"
              >
                Browse marketplace
              </AppLink>
            ),
          },
          emptyFolder: { title: 'This folder is empty' },
          noMatch: {
            title: 'No agents match',
            description: 'No agent matches the search or the selected tags.',
          },
        }}
      />
    </div>
  );
}
