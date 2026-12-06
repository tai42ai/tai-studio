/**
 * `RunIdCell` — the table cell of a run id: its first characters in the mono face,
 * the whole id as the cell's tooltip, and the placeholder for a row with no run id.
 */
import type { CSSProperties } from 'react';

import { TD } from './table';

/** The characters of a run id the cell shows before the ellipsis. */
const RUN_ID_PREVIEW = 12;

const MONO: CSSProperties = { fontFamily: 'var(--tai-font-mono)', whiteSpace: 'nowrap' };

export interface RunIdCellProps {
  readonly runId: string | null;
}

export function RunIdCell({ runId }: RunIdCellProps) {
  if (runId === null) return <TD>—</TD>;
  const shown = runId.length > RUN_ID_PREVIEW ? `${runId.slice(0, RUN_ID_PREVIEW)}…` : runId;
  return (
    <TD style={MONO} title={runId}>
      {shown}
    </TD>
  );
}
