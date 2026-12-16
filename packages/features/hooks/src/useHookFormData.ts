/**
 * The server data the register form reads: the session's execution-key binding and
 * the api-key list it runs as (read only under a checked binding), the full
 * hooks list (overwrite detection), the registered tools with their display names and
 * declared descriptions (the Tool picker), the templated-text template catalog, the
 * conversation targets a subject may point at, and the state-binding editor's
 * catalogs, inherited binding and tool-schema field sources. Every fetch is a
 * shared React Query so the page serves each once.
 */
import type { HookList, StateBinding, TokensPayload, ToolTagEntry } from '@tai42/api-client';
import {
  boundStateNames,
  type ExecutionKeyBinding,
  inheritedBindingReads,
  type StateBindingEditorData,
  stateBindingEditorData,
  stateBindingReads,
  type SubjectTargetsRead,
  type TemplatedTextCatalog,
  toolDescriptionsByName,
  toolsListKey,
  toolTagsKey,
  useApi,
  useExecutionKeyBinding,
  useRegisterRefreshableRead,
  useRegisterRefreshableReads,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { hooksListKey } from './keys';
import { useExecutionKeys } from './use-execution-keys';

export interface HookFormData {
  readonly hooksQuery: UseQueryResult<HookList>;
  readonly keysQuery: UseQueryResult<TokensPayload>;
  readonly toolsQuery: UseQueryResult<string[]>;
  /** The raw-name → display-name map the Tool picker labels its options with. */
  readonly toolDisplayNames: Readonly<Record<string, string>>;
  /** The tools' declarations read; the form states its failure. */
  readonly toolTagsQuery: UseQueryResult<ToolTagEntry[]>;
  /** The raw-name → declared-description map the Tool picker draws and searches. */
  readonly toolDescriptions: Readonly<Record<string, string>>;
  readonly binding: ExecutionKeyBinding;
  readonly existingNames: ReadonlySet<string>;
  readonly templatedTextTemplates: TemplatedTextCatalog;
  /** The subject's conversation-targets read, open-gated. */
  readonly targets: SubjectTargetsRead;
  readonly stateBinding: StateBindingEditorData;
}

/** The state-binding editor's catalogs, inherited binding and tool-schema sources, read
 *  for the trimmed tool and the form's binding. */
function useStateBinding(tool: string, stateBinding: StateBinding | null): StateBindingEditorData {
  const api = useApi();
  const reads = stateBindingReads(api, tool);
  const inherited = inheritedBindingReads(api, tool);
  const states = useQuery(reads.states);
  const stateTemplates = useQuery(reads.stateTemplates);
  const storage = useQuery(reads.storage);
  const templateNames = useQuery(reads.templateNames(storage.data));
  const toolSchema = useQuery(reads.toolSchema);
  const boundStates = boundStateNames(stateBinding);
  const stateAttachments = useQueries({
    queries: reads.stateAttachments(boundStates, states.data),
  });
  const presets = useQuery(inherited.presets);
  const presetVersions = useQuery(inherited.presetVersions(presets.data));
  useRegisterRefreshableReads([
    states,
    stateTemplates,
    storage,
    templateNames,
    toolSchema,
    ...stateAttachments,
    presets,
    presetVersions,
  ]);
  return stateBindingEditorData({
    tool,
    states,
    stateTemplates,
    boundStates,
    stateAttachments,
    storage,
    templateNames,
    toolSchema,
    inherited: { presets, presetVersions },
  });
}

/** The conversation targets a subject may point at; fetched only while the group is open. */
function useConversationTargets(subjectOpen: boolean): SubjectTargetsRead {
  const api = useApi();
  const targetsQuery = useQuery({
    queryKey: ['hooks', 'conversation-targets'],
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
    enabled: subjectOpen,
  });
  useRegisterRefreshableRead(targetsQuery);
  return targetsQuery;
}

export function useHookFormData({
  tool,
  subjectOpen,
  stateBinding: bindingValue,
}: {
  readonly tool: string;
  readonly subjectOpen: boolean;
  /** The form's state binding; its states' attachments are read. */
  readonly stateBinding: StateBinding | null;
}): HookFormData {
  const api = useApi();
  const stateBinding = useStateBinding(tool.trim(), bindingValue);
  // The condition/expr id pickers offer the same stored templates the binding editor resolved.
  const templatedTextTemplates = stateBinding.templatedTextTemplates;
  const targets = useConversationTargets(subjectOpen);
  const binding = useExecutionKeyBinding();
  const keysQuery = useExecutionKeys(binding.mode === 'checked');
  const hooksQuery = useQuery({
    queryKey: hooksListKey(''),
    queryFn: ({ signal }) => api.listHooks(undefined, signal),
  });
  const toolsQuery = useQuery({
    queryKey: toolsListKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const toolDisplayNames = useToolDisplayNames();
  const toolTagsQuery = useQuery({
    queryKey: toolTagsKey,
    queryFn: ({ signal }) => api.listToolTags(signal),
  });
  useRegisterRefreshableRead(hooksQuery);
  useRegisterRefreshableRead(toolTagsQuery);
  const toolDescriptions = useMemo(
    () => toolDescriptionsByName(toolTagsQuery.data ?? []),
    [toolTagsQuery.data],
  );
  const existingNames = useMemo(
    () => new Set((hooksQuery.data?.items ?? []).map((h) => h.name)),
    [hooksQuery.data],
  );

  return {
    hooksQuery,
    keysQuery,
    toolsQuery,
    toolDisplayNames,
    toolTagsQuery,
    toolDescriptions,
    binding,
    existingNames,
    templatedTextTemplates,
    targets,
    stateBinding,
  };
}
