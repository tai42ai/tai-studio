/**
 * The agents surface: one folder explorer of the caller's agent templates, under the
 * page header. Its reads come from the one `useAgentCatalog` read; its route search
 * is the explorer's filter (`?q=`, `?tags=`).
 */
import { PageHeader, type PageProps, Stack } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { AgentExplorer } from './AgentExplorer';
import { useAgentCatalog } from './useAgentCatalog';

/** The agents page. Shell-mounted. */
export function AgentsPage({ search }: PageProps<'agents'>): ReactNode {
  const catalog = useAgentCatalog();
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Capabilities" title="Agents" />
      <AgentExplorer catalog={catalog} search={search} />
    </Stack>
  );
}
