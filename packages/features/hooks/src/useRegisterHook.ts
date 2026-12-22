/**
 * The register (upsert) mutation. On success it invalidates the whole hooks list;
 * in edit mode it closes the host dialog through `onClose`, and in create mode it
 * tells `onRegistered`.
 */
import type { HookRegister } from '@tai42/api-client';
import { invalidateBoundStateAttachments, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import { HOOKS_KEY_ROOT } from './keys';

export function useRegisterHook({
  onClose,
  onFailed,
  onRegistered,
}: {
  readonly onClose?: () => void;
  /** Told every refusal of the write. */
  readonly onFailed?: WriteLineEnds['failed'];
  /** Told the hook a create registered. */
  readonly onRegistered: (params: HookRegister) => void;
}): UseMutationResult<unknown, Error, HookRegister> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: HookRegister) => api.registerHook(params),
    onSuccess: (_registered, params) => {
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === HOOKS_KEY_ROOT });
      void invalidateBoundStateAttachments(queryClient, params.state_binding ?? null);
      if (onClose !== undefined) {
        onClose();
        return;
      }
      onRegistered(params);
    },
    onError: (error, { name }) => {
      onFailed?.({ error, scope: 'save hook', about: `save hook ${name}` });
    },
  });
}
