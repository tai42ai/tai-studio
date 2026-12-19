/** One call and its result: the engine's own tool, or a platform tool through the bridge. */
import { Badge, CodeBlock, formatCost } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { CallOutcome, CallRow } from '../../fold';
import { jsonText } from './json-text';
import { RowCard } from './row-parts';

const UNANSWERED = {
  turn: 'No result: the turn ended',
  work: 'No result: the turn and its work ended',
} as const;

function Outcome({ outcome }: { readonly outcome: CallOutcome }): ReactNode {
  if (outcome.state === 'running') return <span className="tai-muted">Running…</span>;
  if (outcome.state === 'unanswered') {
    return <span className="tai-muted">{UNANSWERED[outcome.ended]}</span>;
  }
  const { data } = outcome.result;
  const cost = 'cost_usd' in data ? data.cost_usd : undefined;
  return (
    <>
      {data.ok ? (
        <CodeBlock code={jsonText(data.result)} language="result" />
      ) : (
        <CodeBlock code={data.error} language="error" />
      )}
      {cost === undefined ? null : (
        <span>
          <Badge variant="neutral">{formatCost(cost)}</Badge>
        </span>
      )}
    </>
  );
}

export function CallCard({ row }: { readonly row: CallRow }): ReactNode {
  const { call, outcome } = row;
  const failed = outcome.state === 'answered' && !outcome.result.data.ok;
  return (
    <RowCard
      owner={row}
      head={
        <>
          <Badge variant={failed ? 'danger' : 'primary'}>
            {call.event === 'bridge.call' ? 'Platform tool' : 'Tool'}
          </Badge>
          <span className="tai-mono" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {call.data.name}
          </span>
        </>
      }
    >
      <CodeBlock code={jsonText(call.data.arguments)} language="arguments" />
      <Outcome outcome={outcome} />
    </RowCard>
  );
}
