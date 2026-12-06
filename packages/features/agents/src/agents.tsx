/**
 * The agents surface. Its route search picks the screen: `?agent=` the editor of one
 * template, `?create=` the editor of a new one, and otherwise the explorer of the
 * caller's templates under the page header, with the "New agent" action and the
 * templates limit line.
 */
import { errorMessage, PageHeader, type PageProps, Stack } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useMyLimits } from './agent-reads';
import { AgentEditorPage } from './AgentEditorPage';
import { AgentExplorer, NewAgentButton } from './AgentExplorer';
import { useAgentCatalog } from './useAgentCatalog';

/** The page header's limits line: the caller's templates against its limit. */
function useLimitsLine(): string | undefined {
  const limits = useMyLimits();
  if (limits.isError) return `Your agent limit could not be read: ${errorMessage(limits.error)}`;
  if (limits.data === undefined) return undefined;
  const { used, limit } = limits.data.max_agents;
  return `${String(used)} of ${String(limit)} agents`;
}

function AgentExplorerPage({ search }: PageProps<'agents'>): ReactNode {
  const catalog = useAgentCatalog();
  const limitsLine = useLimitsLine();
  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Capabilities"
        title="Agents"
        description={limitsLine}
        actions={<NewAgentButton />}
      />
      <AgentExplorer catalog={catalog} search={search} />
    </Stack>
  );
}

/** The agents page. Shell-mounted. */
export function AgentsPage({ search }: PageProps<'agents'>): ReactNode {
  if (search.agent !== undefined) return <AgentEditorPage key={search.agent} name={search.agent} />;
  if (search.create === true) return <AgentEditorPage key="" name={null} />;
  return <AgentExplorerPage search={search} />;
}
