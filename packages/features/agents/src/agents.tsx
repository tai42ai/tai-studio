/**
 * The agents surface. Its route search picks the screen: `?agent=` the editor of one
 * template, `?create=` the editor of a new one, and otherwise the explorer of the
 * caller's templates under the page header, with the "New agent" action, the templates
 * limit line and the notice of a failed re-read.
 */
import type { MeLimits } from '@tai42/api-client';
import {
  errorMessage,
  FailedRefreshBoundary,
  PageHeader,
  type PageProps,
  Stack,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useMyLimits } from './agent-reads';
import { AgentEditorPage } from './AgentEditorPage';
import { AgentExplorer, NewAgentButton } from './AgentExplorer';
import { useAgentCatalog } from './useAgentCatalog';

/** The page header's limits line: the caller's templates against its limit. */
export function limitsLine(
  limits: Pick<UseQueryResult<MeLimits>, 'isLoadingError' | 'error' | 'data'>,
): string | undefined {
  if (limits.isLoadingError) {
    return `Your agent limit could not be loaded: ${errorMessage(limits.error)}`;
  }
  if (limits.data === undefined) return undefined;
  const { used, limit } = limits.data.max_agents;
  return `${String(used)} of ${String(limit)} agents`;
}

function AgentExplorerPage({ search }: PageProps<'agents'>): ReactNode {
  const catalog = useAgentCatalog();
  const limits = useMyLimits();
  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Capabilities"
        title="Agents"
        description={limitsLine(limits)}
        actions={<NewAgentButton />}
      />
      <FailedRefreshBoundary noun="agents" reads={[catalog.agentsQuery, catalog.metaQuery, limits]}>
        <AgentExplorer catalog={catalog} search={search} />
      </FailedRefreshBoundary>
    </Stack>
  );
}

/** The agents page. Shell-mounted. */
export function AgentsPage({ search }: PageProps<'agents'>): ReactNode {
  if (search.agent !== undefined) return <AgentEditorPage key={search.agent} name={search.agent} />;
  if (search.create === true) return <AgentEditorPage key="" name={null} />;
  return <AgentExplorerPage search={search} />;
}
