/**
 * One agents-explorer entry as the list shows it — its table cells and its card: the
 * template's name (a link to its editor), its kind, its newest version and its sharing.
 *
 * SAFETY: names are server-supplied strings, rendered as ESCAPED text through the DS
 * components, never an HTML sink.
 */
import { AppLink, Badge, Card, type ExplorerColumn, TD } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { AgentEntry } from './agent-entries';
import { visibilityLabel } from './agent-visibility';

/** The explorer's columns, in cell order. */
export const AGENT_COLUMNS: readonly ExplorerColumn[] = [
  { key: 'name', header: 'Name' },
  { key: 'kind', header: 'Kind' },
  { key: 'version', header: 'Version' },
  { key: 'visibility', header: 'Visibility' },
];

export interface AgentEntryViewProps {
  readonly entry: AgentEntry;
}

function EntryName({ entry }: AgentEntryViewProps): ReactNode {
  return (
    <span data-testid="agent-name" data-agent={entry.name} data-kind={entry.agent.kind}>
      <AppLink to="agents" search={{ agent: entry.name }} className="tai-link tai-mono">
        {entry.name}
      </AppLink>
    </span>
  );
}

function VisibilityBadge({ entry }: AgentEntryViewProps): ReactNode {
  return (
    <Badge variant={entry.agent.shared_with === null ? 'neutral' : 'primary'}>
      {visibilityLabel(entry.agent)}
    </Badge>
  );
}

/** The entry's table cells, one per {@link AGENT_COLUMNS} entry. */
export function AgentEntryCells({ entry }: AgentEntryViewProps): ReactNode {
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
        <VisibilityBadge entry={entry} />
      </TD>
    </>
  );
}

/** The entry's card for the explorer's card view. */
export function AgentEntryCard({ entry }: AgentEntryViewProps): ReactNode {
  return (
    <Card>
      <div className="tai-stack tai-stack-2">
        <EntryName entry={entry} />
        <div className="tai-row">
          <Badge>{entry.agent.kind}</Badge>
          <span className="tai-muted">{`v${String(entry.agent.version)}`}</span>
          <VisibilityBadge entry={entry} />
        </div>
      </div>
    </Card>
  );
}
