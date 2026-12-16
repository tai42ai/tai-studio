/**
 * `AgentPicker` — picks a registered agent by name from the agent list read
 * (`GET /api/agents`) the host owns and hands in, each row "<agent> v<version>" (the
 * template's newest version). Presentational: it fetches nothing and names no query
 * library. It draws the read's states and its own copy, and flags a stored agent the
 * loaded list does not hold as "not registered".
 */
import type { AgentListing } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { AppLink } from '../navigation/app-link';
import { type ListReadFlags, type NamedListCopy, NamedListPicker } from './named-list-picker';

/** The subset of the agent list read this picker reads; a TanStack query result satisfies it. */
export interface AgentListQuery extends ListReadFlags {
  readonly data: AgentListing | undefined;
}

export interface AgentPickerProps {
  readonly query: AgentListQuery;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** The line under the picker: what reaching the agent means on the host's record. */
  readonly description?: string | undefined;
  /** The host form's field error, shown under the control while the select renders. */
  readonly error?: string | undefined;
}

const COPY: NamedListCopy = {
  label: 'Agent',
  loadingPlaceholder: 'Loading agents…',
  placeholder: 'Select an agent',
  forbiddenNote:
    "This session cannot list agents, so type the agent's exact name. Saving checks that the agent is registered.",
  emptyNote: 'No agents are registered on this deployment.',
  emptyAction: (
    <AppLink to="agents" className="tai-link">
      Open the Agents screen
    </AppLink>
  ),
  unlistedLabel: 'not registered',
  searchLabel: 'Search agents',
};

/** "<agent> v<version>", an agent's picker row. */
function agentOptionLabel(agent: { readonly name: string; readonly version: number }): string {
  return `${agent.name} v${String(agent.version)}`;
}

export function AgentPicker({
  query,
  value,
  onValueChange,
  description,
  error,
}: AgentPickerProps): ReactNode {
  const items = query.data?.items ?? [];
  const names = items.map((item) => item.name);
  const labels = Object.fromEntries(items.map((item) => [item.name, agentOptionLabel(item)]));
  return (
    <NamedListPicker
      query={query}
      names={names}
      labels={labels}
      value={value}
      onValueChange={onValueChange}
      error={error}
      copy={{ ...COPY, description }}
    />
  );
}
