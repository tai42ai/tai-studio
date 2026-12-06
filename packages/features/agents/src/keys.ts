/** TanStack Query keys for the agents feature. */

/** The agents list (`GET /api/agents`), shared with the route form. */
export { agentsListKey, principalsKey } from '@tai42/studio-sdk';

/** One template's active version (`GET /api/agents/{name}`). */
export function agentTemplateKey(name: string) {
  return ['agents', 'template', name] as const;
}

/** One template's version history (`GET /api/agents/{name}/versions`). */
export function agentVersionsKey(name: string) {
  return ['agents', 'versions', name] as const;
}

/** The installed agent kinds (`GET /api/agent-kinds`). */
export const agentKindsKey = ['agents', 'kinds'] as const;

/** The deployment's template defaults (`GET /api/agent-defaults`). */
export const agentDefaultsKey = ['agents', 'defaults'] as const;

/** The caller's limits in effect and its counts (`GET /api/me/limits`). */
export const myLimitsKey = ['me', 'limits'] as const;

/** The sandbox's resolved policy, the network ceiling among it (`GET /api/sandbox`). */
export const sandboxKey = ['sandbox'] as const;

/** The caller's stored files (`GET /api/storage/resources`), the skills picker's choices. */
export const storedFilesKey = ['agents', 'stored-files'] as const;
