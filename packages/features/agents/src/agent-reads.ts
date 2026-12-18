/**
 * The agents feature's reads beyond the list: one template and its history, the installed
 * kinds and skills, the folders of the caller's stored files, the template defaults, the
 * caller's limits and the sandbox's network ceiling — each one TanStack query under its key,
 * so every screen of the feature shares one fetch.
 */
import type { StoredFileRow } from '@tai42/api-client';
import { storedFileIds, storedFilesQuery, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { storedFolders } from './folder-picker-model';
import {
  agentDefaultsKey,
  agentKindsKey,
  agentTemplateKey,
  agentVersionsKey,
  installedSkillsKey,
  myLimitsKey,
  sandboxKey,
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

export function useInstalledSkills() {
  const api = useApi();
  return useQuery({
    queryKey: installedSkillsKey,
    queryFn: ({ signal }) => api.listSkills(signal),
  });
}

function selectStoredFolders(rows: readonly StoredFileRow[]): string[] {
  return storedFolders(storedFileIds(rows));
}

/** The folders of the caller's stored files a template may name by `source`. */
export function useStoredFolders() {
  const api = useApi();
  return useQuery({ ...storedFilesQuery(api), select: selectStoredFolders });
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
