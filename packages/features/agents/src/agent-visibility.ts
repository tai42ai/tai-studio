/** How an agent template's sharing reads: "Private", "Shared" (everyone) or "Shared with <n>". */
import type { AgentSummary } from '@tai42/api-client';

type Sharing = Pick<AgentSummary, 'shared_with'>;

export function visibilityLabel({ shared_with: sharedWith }: Sharing): string {
  if (sharedWith === null) return 'Private';
  if (sharedWith === '*') return 'Shared';
  return `Shared with ${String(sharedWith.length)}`;
}
