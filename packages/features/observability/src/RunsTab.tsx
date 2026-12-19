/**
 * Runs tab — the filterable, paginated runs table ({@link RunsTable}) over the
 * runs index. The filter set and the drilled-in trace id live in the URL, so a view
 * is linkable. Drilling into a run's trace shows the per-run {@link TraceView}.
 */
import { useAppNavigate, useDetailFocus } from '@tai42/studio-sdk';
import { type ReactNode, useEffect } from 'react';

import { mergeSearch } from './filters';
import { traceLinkOf } from './RunRow';
import { RunsTable, type RunsTableProps } from './RunsTable';
import { TraceView } from './TraceView';

export interface RunsTabProps extends RunsTableProps {
  /** The tab was opened by a control that left the page with it, so its panel takes the focus. */
  readonly takesFocus: boolean;
}

export function RunsTab({ search, exports, takesFocus }: RunsTabProps): ReactNode {
  const navigate = useAppNavigate();
  const { listRef, detailRef } = useDetailFocus(search.trace, traceLinkOf);

  useEffect(() => {
    if (takesFocus) listRef.current?.closest<HTMLElement>('[role="tabpanel"]')?.focus();
  }, [takesFocus, listRef]);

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
