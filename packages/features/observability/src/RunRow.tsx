/**
 * One runs-index row. A row the caller reads whole shows every column; a row it reads
 * as facts alone (another principal's) leaves the whole-row columns at the placeholder.
 * A row that carries a `traceId` drills into its trace on a click or Enter/Space; a row
 * without one (a facts-only row, or a run that opened no trace) offers nothing to open.
 */
import type { Run } from '@tai42/api-client';
import { Badge, TD, TR } from '@tai42/studio-sdk';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

import type { RunOutcome } from './filters';
import {
  EMPTY_PLACEHOLDER,
  formatCost,
  formatLatencyMs,
  formatTimestamp,
  formatTokenCount,
} from './format';

/** The run-id cell shows this many characters; the whole id is its tooltip. */
const RUN_ID_PREVIEW = 12;

const MONO: CSSProperties = { fontFamily: 'var(--tai-font-mono)', whiteSpace: 'nowrap' };

const OUTCOME_VARIANT: Readonly<Record<RunOutcome, string>> = {
  running: 'primary',
  success: 'success',
  error: 'danger',
  parked: 'warning',
  aborted: 'neutral',
};

/** The column headers, in the order a row renders its cells. */
export const RUN_COLUMNS: readonly { readonly label: string; readonly numeric?: boolean }[] = [
  { label: 'Started' },
  { label: 'Run' },
  { label: 'Outcome' },
  { label: 'Kind' },
  { label: 'Door' },
  { label: 'Tool' },
  { label: 'Preset' },
  { label: 'Principal' },
  { label: 'Key' },
  { label: 'Attempts', numeric: true },
  { label: 'Calls', numeric: true },
  { label: 'Connections', numeric: true },
  { label: 'Cost', numeric: true },
  { label: 'Input tokens', numeric: true },
  { label: 'Output tokens', numeric: true },
  { label: 'Duration', numeric: true },
];

/** The run's wall time in ms; `null` while it is still running. */
function durationMs(run: Run): number | null {
  if (run.endedAt === null) return null;
  return new Date(run.endedAt).getTime() - new Date(run.startedAt).getTime();
}

function text(value: string | null): string {
  return value ?? EMPTY_PLACEHOLDER;
}

function count(entries: readonly unknown[] | null): string {
  return entries === null ? EMPTY_PLACEHOLDER : String(entries.length);
}

function RunIdCell({ runId }: { readonly runId: string | null }): ReactNode {
  if (runId === null) return <TD>{EMPTY_PLACEHOLDER}</TD>;
  const shown = runId.length > RUN_ID_PREVIEW ? `${runId.slice(0, RUN_ID_PREVIEW)}…` : runId;
  return (
    <TD style={MONO} title={runId}>
      {shown}
    </TD>
  );
}

export interface RunRowProps {
  readonly run: Run;
  readonly onOpen: (traceId: string) => void;
}

export function RunRow({ run, onOpen }: RunRowProps): ReactNode {
  const traceId = run.traceId;
  const drill =
    traceId === null
      ? {}
      : {
          tabIndex: 0,
          'data-trace-id': traceId,
          onClick: () => {
            onOpen(traceId);
          },
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpen(traceId);
            }
          },
          style: { cursor: 'pointer' },
        };
  return (
    <TR data-testid={run.runId === null ? 'run-row-facts' : `run-row-${run.runId}`} {...drill}>
      <TD style={{ whiteSpace: 'nowrap' }}>{formatTimestamp(run.startedAt)}</TD>
      <RunIdCell runId={run.runId} />
      <TD>
        <Badge variant={OUTCOME_VARIANT[run.outcome]}>{run.outcome}</Badge>
      </TD>
      <TD>{run.kind}</TD>
      <TD style={MONO}>{run.door}</TD>
      <TD>{text(run.tool)}</TD>
      <TD>{text(run.preset)}</TD>
      <TD>{text(run.principal)}</TD>
      <TD style={MONO}>{text(run.key)}</TD>
      <TD numeric>{count(run.attempts)}</TD>
      <TD numeric>{count(run.calls)}</TD>
      <TD numeric>{count(run.connections)}</TD>
      <TD numeric>{formatCost(run.costUsd)}</TD>
      <TD numeric>{formatTokenCount(run.inputTokens)}</TD>
      <TD numeric>{formatTokenCount(run.outputTokens)}</TD>
      <TD numeric>{formatLatencyMs(durationMs(run))}</TD>
    </TR>
  );
}
