/**
 * The runs table's acts: Refresh, and the export of the filters' rows as CSV or JSON. A failed
 * export shows its error's text under the acts until the filters change; two formats that
 * failed with one text show it once. A pressed act keeps the keyboard focus while it runs.
 */
import { Button, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { RunsFilter } from './filters';
import { useRunsExport } from './useRunsExport';

export interface RunsActsProps {
  readonly filter: RunsFilter;
  readonly refreshing: boolean;
  readonly onRefresh: () => void;
}

export function RunsActs({ filter, refreshing, onRefresh }: RunsActsProps): ReactNode {
  const csv = useRunsExport(filter, 'csv');
  const json = useRunsExport(filter, 'json');
  const failures = new Set([csv.failureText, json.failureText].filter((text) => text !== null));

  return (
    <>
      <div className="tai-row" style={{ justifyContent: 'flex-end' }}>
        <Button onClick={onRefresh} pending={refreshing} pendingLabel="Refreshing">
          Refresh
        </Button>
        <Button onClick={csv.start} pending={csv.exporting} pendingLabel="Exporting">
          Export CSV
        </Button>
        <Button onClick={json.start} pending={json.exporting} pendingLabel="Exporting">
          Export JSON
        </Button>
      </div>
      {[...failures].map((text) => (
        <ErrorState key={text} message={text} />
      ))}
    </>
  );
}
