/** The row of one event alone: the session's own lines, a turn's end, its usage, a failure. */
import type { SessionEventOf } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  ErrorState,
  formatCost,
  formatLatencyMs,
  formatTimestamp,
  formatTokenCount,
  sessionSearch,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { EventRow } from '../../fold';
import type { RowAct, RowControls } from '../row-controls';
import { ErrorLine } from './ErrorLine';
import { SystemLine, WorkTag } from './row-parts';

export type ExpiryWords = (expired: SessionEventOf<'session.expired'>['data']) => string;

function ForkedLine({
  row,
  to,
}: {
  readonly row: EventRow;
  readonly to: SessionEventOf<'session.forked'>['data'];
}): ReactNode {
  return (
    <SystemLine owner={row}>
      Forked into session{' '}
      <AppLink to="agents" search={sessionSearch(to.session)} className="tai-link tai-mono">
        {to.session}
      </AppLink>
      {to.turn === null ? ' as it stood' : ` from before turn ${String(to.turn)}`}
    </SystemLine>
  );
}

function ToolsLine({
  row,
  tools,
}: {
  readonly row: EventRow;
  readonly tools: SessionEventOf<'tools.changed'>['data'];
}): ReactNode {
  return (
    <div className="tai-row">
      <SystemLine owner={row}>Tools changed</SystemLine>
      {tools.added.map((name) => (
        <Badge key={`+${name}`} variant="success">
          {name}
        </Badge>
      ))}
      {tools.removed.map((name) => (
        <Badge key={`-${name}`} variant="neutral">
          −{name}
        </Badge>
      ))}
    </div>
  );
}

function UsageLine({
  row,
  usage,
}: {
  readonly row: EventRow;
  readonly usage: SessionEventOf<'usage'>['data'];
}): ReactNode {
  return (
    <div className="tai-row">
      <Badge variant="neutral">in {formatTokenCount(usage.input_tokens)}</Badge>
      <Badge variant="neutral">out {formatTokenCount(usage.output_tokens)}</Badge>
      <Badge variant="neutral">{formatCost(usage.cost_usd)}</Badge>
      <WorkTag owner={row} />
    </div>
  );
}

function turnEndWords({ turn, data }: SessionEventOf<'turn.ended'>): string {
  const stopped = data.stopped ? ' · stopped' : '';
  const cause = data.cause === undefined ? '' : ` · ${data.cause}`;
  return `Turn ${String(turn)} ended · ${formatLatencyMs(data.duration_ms)}${stopped}${cause}`;
}

/** The events whose row is one line of words alone. */
type WordedEvent = SessionEventOf<
  | 'session.opened'
  | 'session.agent_version'
  | 'session.asleep'
  | 'session.woke'
  | 'session.closed'
  | 'session.rewound'
  | 'turn.ended'
>;

function wordsOf(event: WordedEvent): string {
  switch (event.event) {
    case 'session.opened':
      return 'Session opened';
    case 'session.agent_version':
      return `Moved to v${String(event.data.to)} from v${String(event.data.from)}`;
    case 'session.asleep':
      return 'Sandbox asleep';
    case 'session.woke':
      return 'Sandbox awake';
    case 'session.closed':
      return `Closed by ${event.data.by}${event.data.forced ? ' with force' : ''}`;
    case 'session.rewound':
      return `Rewound to before turn ${String(event.data.turn)}${
        event.data.files_restored ? ' · files restored to that point' : ' · files left as they were'
      }`;
    case 'turn.ended':
      return turnEndWords(event);
  }
}

export interface EventLineProps {
  readonly row: EventRow;
  readonly position: number;
  readonly controls: RowControls;
  readonly act: RowAct | undefined;
  readonly expiryWords: ExpiryWords;
}

export function EventLine({
  row,
  position,
  controls,
  act,
  expiryWords,
}: EventLineProps): ReactNode {
  const { event } = row;
  switch (event.event) {
    case 'session.expired':
      return (
        <SystemLine owner={row} warning>
          Expired {formatTimestamp(event.data.expires_at)}: {expiryWords(event.data)}
        </SystemLine>
      );
    case 'session.failed':
      return (
        <div className="tai-stack tai-stack-2">
          <ErrorState message={`Session failed: ${event.data.message}`} />
          <span className="tai-mono">{event.data.code}</span>
        </div>
      );
    case 'kind.shutdown_failed':
      return <ErrorState message={`Engine shutdown failed: ${event.data.cause}`} />;
    case 'session.forked':
      return <ForkedLine row={row} to={event.data} />;
    case 'tools.changed':
      return <ToolsLine row={row} tools={event.data} />;
    case 'usage':
      return <UsageLine row={row} usage={event.data} />;
    case 'error':
      return (
        <ErrorLine
          owner={row}
          error={event.data}
          position={position}
          controls={controls}
          act={act}
        />
      );
    default:
      return <SystemLine owner={row}>{wordsOf(event)}</SystemLine>;
  }
}
