/**
 * `useEveryoneRefusal` — why the session may not share a thing with everyone, in the words the
 * server refuses it with, or `undefined` where it may: a member does that signed in, never a
 * key, and only while their `share_with_everyone` setting is on. It stays `undefined` until the
 * capability projection and the caller's limits are read, and where that read fails: the
 * server's refusal of the share then stands.
 */
import { useCallback } from 'react';

import { useApi } from './useApi';
import { useCapabilities } from './useCapabilities';
import { useClientRead } from './useClientRead';

export function useEveryoneRefusal(): string | undefined {
  const api = useApi();
  const { state } = useCapabilities();
  const limits = useClientRead(
    useCallback((signal: AbortSignal) => api.getMyLimits(signal), [api]),
  );
  if (state.status !== 'ready' || !state.projection.access_control_enabled) return undefined;
  const { owner_user_id: owner, principal, user_id: userId } = state.projection;
  if (owner !== null) return 'sharing with everyone is done signed in, not with a key';
  if (limits.data?.share_with_everyone !== false) return undefined;
  return `${principal?.display_name ?? userId} may not share with everyone`;
}
