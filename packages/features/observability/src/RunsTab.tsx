/**
 * Runs tab — the filterable, paginated runs table ({@link RunsTable}) over the
 * runs index. The filter set and the drilled-in trace id live in the URL, so a view
 * is linkable. Drilling into a run's trace shows the per-run {@link TraceView}.
 */
import { useAppNavigate, useDetailFocus } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { mergeSearch } from './filters';
import { traceLinkOf } from './RunRow';
import { RunsTable, type RunsTableProps } from './RunsTable';
import { TraceView } from './TraceView';

export function RunsTab({ search, exports }: RunsTableProps): ReactNode {
  const navigate = useAppNavigate();
  const { listRef, detailRef } = useDetailFocus(search.trace, traceLinkOf);

  if (search.trace !== undefined) {
    return (
      <TraceView
        traceId={search.trace}
        regionRef={detailRef}
        onBack={() => {
          navigate('observability', mergeSearch(search, { trace: undefined }));
        }}
      />
    );
  }

  return (
    <div ref={listRef}>
      <RunsTable search={search} exports={exports} />
    </div>
  );
}
