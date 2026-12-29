/**
 * The platform's answer to the attach a form holds, asked without the write: once per body, and
 * only while the form admits it. The answer is the shown body's own or nothing.
 */
import { ApiError, type StateAttachBody } from '@tai42/api-client';
import { errorMessage, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { stateAttachCheckKey } from './keys';

/** What there is to say of the attach; `null` while it is admitted, unanswered or not asked. */
export type AttachAnswer =
  /** The platform refuses this attach. */
  | { readonly kind: 'refused'; readonly message: string }
  /** The check itself failed, which says nothing of the attach. */
  | { readonly kind: 'failed'; readonly message: string; readonly retry: () => void }
  | null;

export function useAttachCheck({
  state,
  template,
  body,
  admitted,
}: {
  readonly state: string;
  readonly template: string;
  readonly body: StateAttachBody;
  /** Whether the form's own check admits the body. */
  readonly admitted: boolean;
}): AttachAnswer {
  const api = useApi();
  const { error, refetch } = useQuery({
    queryKey: stateAttachCheckKey(state, template, body),
    queryFn: ({ signal }) => api.checkStateAttach(state, template, body, signal),
    enabled: admitted,
    // An answer holds for the state as it was when asked: it is kept only while it is shown.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (!admitted || error === null) return null;
  // The attach's own refusal over the stored records is where a migration is offered.
  if (api.stateMigrationRefusalFromError(error)?.kind === 'narrows') return null;
  const message = errorMessage(error);
  if (error instanceof ApiError && error.status < 500) return { kind: 'refused', message };
  return { kind: 'failed', message, retry: () => void refetch() };
}
