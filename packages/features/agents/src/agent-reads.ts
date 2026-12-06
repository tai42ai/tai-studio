/**
 * The agents feature's reads beyond the list: one template and its history, the installed
 * kinds, the template defaults, the caller's limits, the sandbox's network ceiling, the
 * caller's stored files and the deployment's principals — each one TanStack query under its
 * key, so every screen of the feature shares one fetch.
 */
import { useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import {
  agentDefaultsKey,
  agentKindsKey,
  agentTemplateKey,
  agentVersionsKey,
  myLimitsKey,
  principalsKey,
  sandboxKey,
  storedFilesKey,
} from './keys';

export function useAgentTemplate(name: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: agentTemplateKey(name ?? ''),
    queryFn: ({ signal }) => api.getAgent(name ?? '', signal),
    enabled: name !== null,
  });
}

export function useAgentVersions(name: string) {
  const api = useApi();
  return useQuery({
    queryKey: agentVersionsKey(name),
    queryFn: ({ signal }) => api.listAgentVersions(name, signal),
  });
}

export function useAgentKinds() {
  const api = useApi();
  return useQuery({
    queryKey: agentKindsKey,
    queryFn: ({ signal }) => api.listAgentKinds(signal),
  });
}

export function useAgentDefaults() {
  const api = useApi();
  return useQuery({
    queryKey: agentDefaultsKey,
    queryFn: ({ signal }) => api.getAgentDefaults(signal),
  });
}

export function useMyLimits() {
  const api = useApi();
  return useQuery({ queryKey: myLimitsKey, queryFn: ({ signal }) => api.getMyLimits(signal) });
}

export function useSandbox() {
  const api = useApi();
  return useQuery({ queryKey: sandboxKey, queryFn: ({ signal }) => api.getSandbox(signal) });
}

/** The ids of the caller's stored files. */
export function useStoredFiles() {
  const api = useApi();
  return useQuery({
    queryKey: storedFilesKey,
    queryFn: async ({ signal }) =>
      (await api.listStorageResources(signal)).resources.map((row) => row.id),
  });
}

export function usePrincipals() {
  const api = useApi();
  return useQuery({
    queryKey: principalsKey,
    queryFn: ({ signal }) => api.listPrincipals(signal),
  });
}
