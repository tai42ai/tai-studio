/**
 * One agents-explorer entry as the list shows it — its table cells and its card: the
 * template's name, its kind and its version.
 *
 * SAFETY: names are server-supplied strings, rendered as ESCAPED text through the DS
 * components, never an HTML sink.
 */
import { Badge, Card, type ExplorerColumn, TD } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { AgentEntry } from './agent-entries';

/** The explorer's columns, in cell order. */
export const AGENT_COLUMNS: readonly ExplorerColumn[] = [
  { key: 'name', header: 'Name' },
  { key: 'kind', header: 'Kind' },
  { key: 'version', header: 'Version' },
];

export interface AgentEntryViewProps {
  readonly entry: AgentEntry;
}

function EntryName({ entry }: AgentEntryViewProps): ReactNode {
  return (
    <span
      className="tai-mono"
      data-testid="agent-name"
      data-agent={entry.name}
      data-kind={entry.agent.kind}
    >
      {entry.name}
    </span>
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
      <TD>{entry.agent.version}</TD>
    </>
  );
}

/** The entry's card for the explorer's card view. */
export function AgentEntryCard({ entry }: AgentEntryViewProps): ReactNode {
  return (
    <Card>
      <div className="tai-stack tai-stack-2">
        <div className="tai-row">
          <EntryName entry={entry} />
          <Badge>{entry.agent.kind}</Badge>
        </div>
        <span className="tai-muted">Version {entry.agent.version}</span>
      </div>
    </Card>
  );
}
