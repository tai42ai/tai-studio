/** TanStack Query keys for the agents feature. */

/**
 * The agents list, the installed kinds, a template's version history, the caller's limits and
 * the sandbox's resolved policy, each read by other features too.
 */
export {
  agentKindsKey,
  agentsListKey,
  agentVersionsKey,
  myLimitsKey,
  sandboxKey,
} from '@tai42/studio-sdk';

/** One template's active version (`GET /api/agents/{name}`). */
export function agentTemplateKey(name: string) {
  return ['agents', 'template', name] as const;
}

/** The installed skills a template may name (`GET /api/skills`). */
export const installedSkillsKey = ['agents', 'skills'] as const;

/** The deployment's template defaults (`GET /api/agent-defaults`). */
export const agentDefaultsKey = ['agents', 'defaults'] as const;
