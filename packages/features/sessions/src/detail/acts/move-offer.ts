/** Whether the session can be moved to another version of its agent, by the versions read. */
import type { AgentTemplateVersion, schemas } from '@tai42/api-client';
import type { UseQueryResult } from '@tanstack/react-query';

export type MoveOffer =
  | { readonly state: 'absent' }
  /** The versions' opening read failed. */
  | { readonly state: 'failed'; readonly error: unknown; readonly retry: () => void }
  | { readonly state: 'offered' };

export function moveOffer(
  { agent_version }: Pick<schemas.Session, 'agent_version'>,
  versions: UseQueryResult<AgentTemplateVersion[]>,
): MoveOffer {
  if (versions.isLoadingError) {
    return { state: 'failed', error: versions.error, retry: () => void versions.refetch() };
  }
  const another = versions.data?.some(({ version }) => version !== agent_version) === true;
  return { state: another ? 'offered' : 'absent' };
}
