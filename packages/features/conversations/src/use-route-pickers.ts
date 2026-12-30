/**
 * The reads the route form's pickers draw from: the target pickers' agents, tools and
 * sessions (`useTargetPickers`), the installed channels, the picked channel's connections, the
 * api-key list and the stored routes, each under its shared query key so another screen's
 * cached read serves the form and the form's serves it. The key list runs only while the Runs
 * as field shows (a checked binding), the connections and connectors only while the picked
 * channel names a connector, the routes only on a create.
 */
import type { ApiClient, Channels, ConnectorsResponse, TokensPayload } from '@tai42/api-client';
import {
  channelsListKey,
  connectionsKey,
  connectorsKey,
  type ExecutionKeyBinding,
  isForbiddenError,
  type TargetKind,
  tokensPayloadKey,
  useApi,
  useExecutionKeyBinding,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { conversationRoutesKey } from './keys';
import { type TargetPickers, useTargetPickers } from './use-target-pickers';

export interface RoutePickers extends TargetPickers {
  readonly channels: UseQueryResult<Channels>;
  /**
   * The connector the picked channel's accounts are connected with; `null` for a channel with
   * none, `undefined` while the channel is not known from the list.
   */
  readonly connectorId: string | null | undefined;
  readonly connections: UseQueryResult<Awaited<ReturnType<ApiClient['listConnections']>>>;
  readonly connectors: UseQueryResult<ConnectorsResponse>;
  /** The stored routes the caller reads, for a create's name in use. */
  readonly routes: UseQueryResult<Awaited<ReturnType<ApiClient['listConversationRoutes']>>>;
  readonly keys: UseQueryResult<TokensPayload>;
  /** How the form binds its execution key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
}

/** The picked channel's connector; a list the session may not read any more says none. */
function pickedConnectorId(
  channels: UseQueryResult<Channels>,
  picked: string | undefined,
): string | null | undefined {
  if (channels.isError && isForbiddenError(channels.error)) return undefined;
  return channels.data?.channels.find(({ name }) => name === picked)?.connector_id;
}

export function useRoutePickers({
  targetKind,
  channel,
  creating,
}: {
  readonly targetKind: TargetKind | undefined;
  readonly channel: string | undefined;
  readonly creating: boolean;
}): RoutePickers {
  const api = useApi();
  const binding = useExecutionKeyBinding();
  const target = useTargetPickers(targetKind);
  const channels = useQuery({
    queryKey: channelsListKey,
    queryFn: ({ signal }) => api.listChannels(signal),
  });
  const connectorId = pickedConnectorId(channels, channel);
  const connected = typeof connectorId === 'string';
  const connections = useQuery({
    queryKey: connectionsKey,
    queryFn: ({ signal }) => api.listConnections(signal),
    enabled: connected,
  });
  const connectors = useQuery({
    queryKey: connectorsKey,
    queryFn: ({ signal }) => api.listConnectors(signal),
    enabled: connected,
  });
  const routes = useQuery({
    queryKey: conversationRoutesKey,
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
    enabled: creating,
  });
  const keys = useQuery({
    queryKey: tokensPayloadKey,
    queryFn: ({ signal }) => api.listTokensPayload(signal),
    enabled: binding.mode === 'checked',
  });
  return { ...target, channels, connectorId, connections, connectors, routes, keys, binding };
}
