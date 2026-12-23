/**
 * The reads the route form's pickers draw from: the target pickers' agents, tools and
 * sessions (`useTargetPickers`), the installed channels and the api-key list, each under the
 * SDK's shared query key so another screen's cached read serves the form and the
 * form's serves it. The key list runs only while the Runs as field shows (a checked
 * binding).
 */
import type { Channels, TokensPayload } from '@tai42/api-client';
import {
  channelsListKey,
  type ExecutionKeyBinding,
  type TargetKind,
  tokensPayloadKey,
  useApi,
  useExecutionKeyBinding,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { type TargetPickers, useTargetPickers } from './use-target-pickers';

export interface RoutePickers extends TargetPickers {
  readonly channels: UseQueryResult<Channels>;
  readonly keys: UseQueryResult<TokensPayload>;
  /** How the form binds its execution key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
}

export function useRoutePickers(targetKind: TargetKind | undefined): RoutePickers {
  const api = useApi();
  const binding = useExecutionKeyBinding();
  const target = useTargetPickers(targetKind);
  const channels = useQuery({
    queryKey: channelsListKey,
    queryFn: ({ signal }) => api.listChannels(signal),
  });
  const keys = useQuery({
    queryKey: tokensPayloadKey,
    queryFn: ({ signal }) => api.listTokensPayload(signal),
    enabled: binding.mode === 'checked',
  });
  return { ...target, channels, keys, binding };
}
