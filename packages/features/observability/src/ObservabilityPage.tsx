/**
 * Observability dashboard — the largest feature surface. Two URL-driven tabs
 * (`dashboard` + `runs`): the stats and a run's trace are monitoring reads, the runs
 * table reads the runs index.
 * The full filter set, the active tab, and the drilled-in trace id all live in
 * the route search params: they are read from `props.search` and written back
 * through the shell's `navigate` (features never touch a router directly), which
 * keeps every view linkable/refreshable and lets the filter set survive the
 * stats→runs drill-through. Loading, empty, and (loud) error states follow the
 * shared UI conventions; the monitoring "read not supported" 501 gets its own
 * dedicated state, rendered by the stats tab and the trace view.
 */
import {
  FailedRefreshBoundary,
  mergeSearch,
  PageHeader,
  type PageProps,
  Tabs,
  useAppNavigate,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { activeTab, runsFilter, type TabId } from './filters';
import { RunsTab } from './RunsTab';
import { StatsTab } from './StatsTab';
import { useRunsExports } from './useRunsExports';

export function ObservabilityPage({ search }: PageProps<'observability'>): ReactNode {
  const navigate = useAppNavigate();
  const current = activeTab(search);
  const runsExports = useRunsExports(runsFilter(search));
  const [viewRunsPressed, setViewRunsPressed] = useState(false);

  return (
    <div data-testid="observability-page" className="tai-stack tai-stack-6">
      <PageHeader eyebrow="Observability" title="Dashboard" />

      <FailedRefreshBoundary noun="dashboard">
        <Tabs
          value={current}
          onValueChange={(value) => {
            setViewRunsPressed(false);
            navigate('observability', mergeSearch(search, { tab: value as TabId }));
          }}
          items={[
            {
              value: 'dashboard',
              label: 'Dashboard',
              content: (
                <StatsTab
                  search={search}
                  onViewRuns={() => {
                    setViewRunsPressed(true);
                    navigate(
                      'observability',
                      mergeSearch(search, { tab: 'runs', trace: undefined }),
                    );
                  }}
                />
              ),
            },
            {
              value: 'runs',
              label: 'Runs',
              content: (
                <RunsTab search={search} exports={runsExports} takesFocus={viewRunsPressed} />
              ),
            },
          ]}
        />
      </FailedRefreshBoundary>
    </div>
  );
}
