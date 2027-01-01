/**
 * One agents-explorer entry as the list shows it — its table cells and its card: the
 * template's name (a link to its editor), its kind, its active version, its sharing
 * and whether it is disabled. For a caller who may open a session, an enabled template also
 * carries its "Open a session" act.
 *
 * SAFETY: names are server-supplied strings, rendered as ESCAPED text through the DS
 * components, never an HTML sink.
 */
import { AppLink, Badge, Card, type ExplorerColumn, OwnershipBadges, TD } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { AgentEntry } from './agent-entries';

const AGENT_COLUMNS: readonly ExplorerColumn[] = [
  { key: 'name', header: 'Name' },
  { key: 'kind', header: 'Kind' },
  { key: 'version', header: 'Version' },
  { key: 'visibility', header: 'Visibility' },
];

/** The explorer's columns, in cell order; the acts' column only for a caller who has the act. */
export function agentColumns(canOpenSession: boolean): readonly ExplorerColumn[] {
  return canOpenSession ? [...AGENT_COLUMNS, { key: 'actions', header: 'Actions' }] : AGENT_COLUMNS;
}

export interface AgentEntryViewProps {
  readonly entry: AgentEntry;
  /** Whether the caller may open a session. */
  readonly canOpenSession: boolean;
}

function EntryName({ entry }: { readonly entry: AgentEntry }): ReactNode {
  return (
    <span data-testid="agent-name" data-agent={entry.name} data-kind={entry.agent.kind}>
      <AppLink to="agents" search={{ agent: entry.name }} className="tai-link tai-mono">
        {entry.name}
      </AppLink>
    </span>
  );
}

/** Opens the Sessions tab's open dialog with this template chosen. */
function OpenSessionLink({ agentName }: { readonly agentName: string }): ReactNode {
  return (
    <AppLink
      to="agents"
      search={{ tab: 'sessions', open: agentName }}
      className="tai-btn tai-btn-secondary"
      aria-label={`Open a session with ${agentName}`}
    >
      Open a session
    </AppLink>
  );
}

/** The entry's table cells, one per {@link agentColumns} column. */
export function AgentEntryCells({ entry, canOpenSession }: AgentEntryViewProps): ReactNode {
  return (
    <>
      <TD>
        <EntryName entry={entry} />
      </TD>
      <TD>
        <Badge>{entry.agent.kind}</Badge>
      </TD>
      <TD>{`v${String(entry.agent.version)}`}</TD>
      <TD>
        <OwnershipBadges sharedWith={entry.agent.shared_with} enabled={entry.agent.enabled} />
      </TD>
      {canOpenSession ? (
        <TD>{entry.agent.enabled ? <OpenSessionLink agentName={entry.name} /> : null}</TD>
      ) : null}
    </>
  );
}

/** The entry's card for the explorer's card view. */
export function AgentEntryCard({ entry, canOpenSession }: AgentEntryViewProps): ReactNode {
  return (
    <Card>
      <div className="tai-stack tai-stack-2">
        <EntryName entry={entry} />
        <div className="tai-row">
          <Badge>{entry.agent.kind}</Badge>
          <span className="tai-muted">{`v${String(entry.agent.version)}`}</span>
          <OwnershipBadges sharedWith={entry.agent.shared_with} enabled={entry.agent.enabled} />
        </div>
        {canOpenSession && entry.agent.enabled ? (
          <div className="tai-row">
            <OpenSessionLink agentName={entry.name} />
          </div>
        ) : null}
      </div>
    </Card>
  );
}
