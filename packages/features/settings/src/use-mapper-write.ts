/** The one way the access-control mapper writes: each write reads the mapper's lists again. */
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import { authRoutesKey, publicRoutesKey, scopesKey, tokensPayloadKey } from './keys';

/**
 * A mutation of the mapper. The scope map and the route lists are read again whatever the
 * answer, since the write may stand although its answer is a failure; so are the API keys
 * where it rewrites their policies.
 */
export function useMapperWrite<Answer, Sent = void>({
  rewritesPolicies,
  ...write
}: {
  readonly mutationFn: (sent: Sent) => Promise<Answer>;
  readonly rewritesPolicies: boolean;
  readonly onSuccess?: (answer: Answer, sent: Sent) => void;
  readonly onError: (error: Error, sent: Sent) => void;
}): UseMutationResult<Answer, Error, Sent> {
  const queryClient = useQueryClient();
  return useMutation({
    ...write,
    onSettled: () => {
      const lists = [scopesKey, authRoutesKey, publicRoutesKey];
      for (const queryKey of rewritesPolicies ? [...lists, tokensPayloadKey] : lists) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
