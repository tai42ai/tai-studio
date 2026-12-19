/**
 * One runs-index row. A row the caller reads whole shows every column; a row it reads
 * as facts alone (another principal's) leaves the whole-row columns at the placeholder.
 * A row that carries a `traceId` opens its trace on a pointer click, and its View link
 * is the keyboard's way there; either way the row reports that it opened it. A row
 * without one offers nothing to open.
 */
import type { Run } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  EMPTY_PLACEHOLDER,
  formatCost,
  formatLatencyMs,
  formatTimestamp,
  formatTokenCount,
  openTargetProps,
  RunIdCell,
  TD,
  TR,
  useAppNavigate,
} from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import { mergeSearch, type ObservabilitySearch, type RunOutcome } from './filters';
import { RUN_OUTCOME_LABEL } from './run-outcome-words';
import { RunCallsCell } from './RunCallsCell';
import { RunConnectionsCell } from './RunConnectionsCell';

const NOWRAP: CSSProperties = { whiteSpace: 'nowrap' };

const OUTCOME_VARIANT: Readonly<Record<RunOutcome, string>> = {
  running: 'primary',
  success: 'success',
  error: 'danger',
  parked: 'warning',
  aborted: 'neutral',
};

const KIND_LABEL: Readonly<Record<Run['kind'], string>> = {
  turn: 'Turn',
  tool: 'Tool run',
  'model-call': 'Model call',
};

/** The column headers, in the order a row renders its cells. */
export const RUN_COLUMNS: readonly { readonly label: string; readonly numeric?: boolean }[] = [
  { label: 'When' },
  { label: 'Run' },
  { label: 'Kind' },
  { label: 'Door' },
  { label: 'Principal' },
  { label: 'Tool' },
  { label: 'Preset' },
  { label: 'Outcome' },
  { label: 'Duration', numeric: true },
  { label: 'Cost', numeric: true },
  { label: 'Tokens', numeric: true },
  { label: 'Session' },
  { label: 'Connections' },
  { label: 'Attempts', numeric: true },
  { label: 'Calls' },
  { label: 'Trace' },
];

function PrincipalCell({ run }: { readonly run: Run }): ReactNode {
  if (run.runId === null) {
    return (
      <TD style={NOWRAP}>
        <span className="tai-muted">Another person&apos;s</span>
      </TD>
    );
  }
  return (
    <TD className="tai-mono" style={NOWRAP}>
      {run.principal ?? EMPTY_PLACEHOLDER}
      {run.key === null ? null : <div className="tai-muted">{`key ${run.key}`}</div>}
    </TD>
  );
}

function presetText({ preset, version }: Run): string {
  if (preset === null) return EMPTY_PLACEHOLDER;
  return version === null ? preset : `${preset} v${String(version)}`;
}

function DurationCell({ run }: { readonly run: Run }): ReactNode {
  const { startedAt, endedAt } = run;
  return (
    <TD numeric>
      {endedAt === null ? (
        <span className="tai-muted">running</span>
      ) : (
        formatLatencyMs(new Date(endedAt).getTime() - new Date(startedAt).getTime())
      )}
    </TD>
  );
}

function SessionCell({ run }: { readonly run: Run }): ReactNode {
  const { kind, session, turn } = run;
  if (kind !== 'turn' || session === null || turn === null) return <TD>{EMPTY_PLACEHOLDER}</TD>;
  return (
    <TD style={NOWRAP}>
      <AppLink to="sessions" search={{ session }} className="tai-link">
        {`Turn ${String(turn)}`}
      </AppLink>
    </TD>
  );
}

/** The selector of the View link of a listed run, within the runs table. */
export function viewLinkOf(runId: string): string {
  return `[data-run-id="${CSS.escape(runId)}"] > td:last-child a`;
}

export interface RunRowProps {
  readonly run: Run;
  /** The address the row is listed under, which a link to its trace keeps. */
  readonly search: ObservabilitySearch;
  /** The row's trace is being opened from this row. */
  readonly onOpen: (run: Run) => void;
}

export function RunRow({ run, search, onOpen }: RunRowProps): ReactNode {
  const navigate = useAppNavigate();
  const { traceId } = run;
  const traceSearch = traceId === null ? undefined : mergeSearch(search, { trace: traceId });
  const open =
    traceSearch === undefined
      ? undefined
      : () => {
          onOpen(run);
          navigate('observability', traceSearch);
        };
  return (
    <TR
      data-testid={run.runId === null ? 'run-row-facts' : `run-row-${run.runId}`}
      data-run-id={run.runId ?? undefined}
      data-trace-id={traceId ?? undefined}
      {...openTargetProps({ onOpen: open, ignoreWithin: 'details' })}
    >
      <TD style={NOWRAP}>{formatTimestamp(run.startedAt)}</TD>
      <RunIdCell runId={run.runId} />
      <TD style={NOWRAP}>{KIND_LABEL[run.kind]}</TD>
      <TD className="tai-mono" style={NOWRAP}>
        {run.door}
      </TD>
      <PrincipalCell run={run} />
      <TD className="tai-mono" style={NOWRAP}>
        {run.tool ?? EMPTY_PLACEHOLDER}
      </TD>
      <TD style={NOWRAP}>{presetText(run)}</TD>
      <TD>
        <Badge variant={OUTCOME_VARIANT[run.outcome]}>{RUN_OUTCOME_LABEL[run.outcome]}</Badge>
      </TD>
      <DurationCell run={run} />
      <TD numeric>{formatCost(run.costUsd)}</TD>
      <TD numeric style={NOWRAP}>
        {`${formatTokenCount(run.inputTokens)} / ${formatTokenCount(run.outputTokens)}`}
      </TD>
      <SessionCell run={run} />
      <RunConnectionsCell connections={run.connections} />
      <TD numeric>{run.attempts === null ? EMPTY_PLACEHOLDER : run.attempts.length}</TD>
      <RunCallsCell calls={run.calls} />
      <TD>
        {traceSearch === undefined ? (
          EMPTY_PLACEHOLDER
        ) : (
          <AppLink
            to="observability"
            search={traceSearch}
            className="tai-link"
            onClick={() => {
              onOpen(run);
            }}
          >
            View
          </AppLink>
        )}
      </TD>
    </TR>
  );
}
