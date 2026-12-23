/**
 * The agents surface. Its route search picks the screen: `?agent=` the editor of one template,
 * `?create=` the editor of a new one, and otherwise the explorer of the caller's templates under
 * the page header, with the "New agent" action where the caller may create one, the templates
 * limit line and the notice of a failed re-read. The page holds one line for a write the server
 * refused once its dialog or its form is gone, said under the header of the screen the person is
 * on when it ends.
 */
import type { MeLimits } from '@tai42/api-client';
import {
  errorMessage,
  FailedRefreshBoundary,
  PageHeader,
  type PageProps,
  Stack,
  useWriteLine,
  WriteFailure,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useMyLimits } from './agent-reads';
import { AgentEditorPage } from './AgentEditorPage';
import { AgentExplorer, NewAgentButton } from './AgentExplorer';
import { CreatingAgentsOutside, useCanCreateAgent } from './create-agent-access';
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

function AgentExplorerPage({
  search,
  lineEnds,
  refusalLine,
}: PageProps<'agents'> & {
  readonly lineEnds: WriteLineEnds;
  readonly refusalLine: WriteFailureProps | null;
}): ReactNode {
  const catalog = useAgentCatalog();
  const limits = useMyLimits();
  const canCreate = useCanCreateAgent();
  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Capabilities"
        title="Agents"
        description={limitsLine(limits)}
        actions={canCreate ? <NewAgentButton /> : undefined}
      />
      {canCreate ? null : <CreatingAgentsOutside />}
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="agents" reads={[catalog.agentsQuery, catalog.metaQuery, limits]}>
        <AgentExplorer catalog={catalog} search={search} lineEnds={lineEnds} />
      </FailedRefreshBoundary>
    </Stack>
  );
}

/** The agents page. Shell-mounted. */
export function AgentsPage({ search }: PageProps<'agents'>): ReactNode {
  const screen = search.agent ?? (search.create === true ? '' : null);
  const { ends: lineEnds, line: refusalLine } = useWriteLine(screen);
  if (screen === null) {
    return <AgentExplorerPage search={search} lineEnds={lineEnds} refusalLine={refusalLine} />;
  }
  return (
    <AgentEditorPage
      key={screen}
      name={search.agent ?? null}
      lineEnds={lineEnds}
      refusalLine={refusalLine}
    />
  );
}
