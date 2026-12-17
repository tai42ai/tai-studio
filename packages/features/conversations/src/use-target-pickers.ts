/**
 * The reads a conversation target's pickers draw from: the registered agents and the
 * registered tools with their display names and declared descriptions, each under the
 * SDK's shared query key so another screen's cached read serves the form and the
 * form's serves it. The pickers themselves are presentational (in the SDK); this
 * feature owns the queries.
 */
import type { AgentListing, ToolTagEntry } from '@tai42/api-client';
import {
  agentsListKey,
  toolDescriptionsByName,
  toolsListKey,
  toolTagsKey,
  useApi,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

export interface TargetPickers {
  readonly agents: UseQueryResult<AgentListing>;
  readonly tools: UseQueryResult<string[]>;
  /** The raw-name → display-name map the tool picker labels its options with. */
  readonly toolDisplayNames: Readonly<Record<string, string>>;
  /** The tools' declarations read; its failure is stated on the tool field. */
  readonly toolTags: UseQueryResult<ToolTagEntry[]>;
  /** The raw-name → declared-description map the tool picker draws and searches. */
  readonly toolDescriptions: Readonly<Record<string, string>>;
}

export function useTargetPickers(): TargetPickers {
  const api = useApi();
  const toolDisplayNames = useToolDisplayNames();
  const agents = useQuery({
    queryKey: agentsListKey,
    queryFn: ({ signal }) => api.listAgents(signal),
  });
  const tools = useQuery({
    queryKey: toolsListKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const toolTags = useQuery({
    queryKey: toolTagsKey,
    queryFn: ({ signal }) => api.listToolTags(signal),
  });
  const toolDescriptions = useMemo(
    () => toolDescriptionsByName(toolTags.data ?? []),
    [toolTags.data],
  );
  return { agents, tools, toolDisplayNames, toolTags, toolDescriptions };
}
