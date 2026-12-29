/** The one way the access-control mapper writes: each write reads the mapper's lists again. */
import type { ApiClient } from '@tai42/api-client';
import type { WriteLineEnds } from '@tai42/studio-sdk';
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

type RouteWriteAnswer = Awaited<ReturnType<ApiClient['pinRoutePublic']>>;

/**
 * A mapper write that gives a url another place, a scope or the public marker. The scope it
 * takes the last url from is removed from every key, and `onNoted` is told so.
 */
export function useRouteWrite<Sent = void>({
  scope,
  onNoted,
  onSuccess,
  ...write
}: {
  readonly mutationFn: (sent: Sent) => Promise<RouteWriteAnswer>;
  /** The name of the write. */
  readonly scope: string;
  readonly onNoted: WriteLineEnds['noted'];
  readonly onSuccess: (answer: RouteWriteAnswer, sent: Sent) => void;
  readonly onError: (error: Error, sent: Sent) => void;
}): UseMutationResult<RouteWriteAnswer, Error, Sent> {
  return useMapperWrite({
    ...write,
    rewritesPolicies: true,
    onSuccess: (answer, sent) => {
      onSuccess(answer, sent);
      const { emptied_scope: emptied, rewritten_keys: keys } = answer;
      if (emptied === null) return;
      onNoted({
        scope,
        lines: [
          `Scope '${emptied}' has no address left and was removed from ${String(keys)} key(s).`,
        ],
      });
    },
  });
}
