/**
 * Tracing tab — the filterable, paginated runs table ({@link RunsTable}) over the
 * runs index. The filter set and the drilled-in trace id live in the URL, so a view
 * is linkable. Drilling into a run's trace shows the per-run {@link TraceView}.
 */
import { useAppNavigate } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { mergeSearch, type ObservabilitySearch } from './filters';
import { RunsTable } from './RunsTable';
import { TraceView } from './TraceView';

export function TracingTab({ search }: { readonly search: ObservabilitySearch }): ReactNode {
  const navigate = useAppNavigate();

  if (search.trace !== undefined) {
    return (
      <TraceView
        traceId={search.trace}
        onBack={() => {
          navigate('observability', mergeSearch(search, { trace: undefined }));
        }}
      />
    );
  }

  return <RunsTable search={search} />;
}
