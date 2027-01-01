/**
 * The Agents tab: the explorer of the caller's templates with the notice of a failed re-read, the
 * "New agent" action where the caller may create one, the templates' limit line, and the editor of
 * the template the address names or of a new one.
 */
import {
  FailedRefreshBoundary,
  type HandedTab,
  type HandedTabPageProps,
  type HandedTabProps,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useMyLimits } from './agent-reads';
import { AgentEditorPage } from './AgentEditorPage';
import { AgentExplorer, NewAgentButton } from './AgentExplorer';
import { CreatingAgentsOutside, useCanCreateAgent } from './create-agent-access';
import { AgentLimitLine } from './limit-lines';
import { useAgentCatalog } from './useAgentCatalog';

function AgentsActions(): ReactNode {
  return useCanCreateAgent() ? <NewAgentButton /> : <CreatingAgentsOutside />;
}

function AgentsContent({ search, ends }: HandedTabProps): ReactNode {
  const catalog = useAgentCatalog();
  const limits = useMyLimits();
  return (
    <FailedRefreshBoundary noun="agents" reads={[catalog.agentsQuery, catalog.metaQuery, limits]}>
      <AgentExplorer catalog={catalog} search={search} lineEnds={ends} />
    </FailedRefreshBoundary>
  );
}

function AgentPage({ search, ends, titleRef, refusalLine }: HandedTabPageProps): ReactNode {
  return (
    // One agent's editor is one view: no draft of it carries to another's.
    <AgentEditorPage
      key={search.agent ?? ''}
      name={search.agent ?? null}
      titleRef={titleRef}
      lineEnds={ends}
      refusalLine={refusalLine}
    />
  );
}

export const agentsTab: HandedTab = {
  Description: AgentLimitLine,
  Actions: AgentsActions,
  Content: AgentsContent,
  Page: AgentPage,
};
