/** TanStack Query keys for the agents feature. */

/** The agents list, a template's version history and the caller's limits, each read by other features too. */
export { agentsListKey, agentVersionsKey, myLimitsKey } from '@tai42/studio-sdk';

/** One template's active version (`GET /api/agents/{name}`). */
export function agentTemplateKey(name: string) {
  return ['agents', 'template', name] as const;
}

/** The installed agent kinds (`GET /api/agent-kinds`). */
export const agentKindsKey = ['agents', 'kinds'] as const;

/** The installed skills a template may name (`GET /api/skills`). */
export const installedSkillsKey = ['agents', 'skills'] as const;

/** The deployment's template defaults (`GET /api/agent-defaults`). */
export const agentDefaultsKey = ['agents', 'defaults'] as const;

/** The sandbox's resolved policy, the network ceiling among it (`GET /api/sandbox`). */
export const sandboxKey = ['sandbox'] as const;
