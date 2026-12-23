/**
 * Whether the caller may create an agent, and the line that stands in place of a create control
 * they are not offered.
 */
import { apiRoutes } from '@tai42/api-client';
import { OutsideAccessNote, useCanWrite } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function useCanCreateAgent(): boolean {
  return useCanWrite(apiRoutes.post_api_agents.path);
}

export function CreatingAgentsOutside(): ReactNode {
  return (
    <OutsideAccessNote>
      Creating agents is outside your access — it needs write access to agents.
    </OutsideAccessNote>
  );
}
