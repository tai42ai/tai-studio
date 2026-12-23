/**
 * The items the agents explorer lists: every agent template the caller's list holds,
 * each keyed by its name — the key its overlay row files it under in the one
 * organization tree.
 */
import type { AgentSummary } from '@tai42/api-client';

export interface AgentEntry {
  readonly name: string;
  readonly agent: AgentSummary;
}

/** One entry per listed template, in the list's order. */
export function agentEntries(agents: readonly AgentSummary[]): AgentEntry[] {
  return agents.map((agent) => ({ name: agent.name, agent }));
}
