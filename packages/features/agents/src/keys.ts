/** TanStack Query keys for the agents feature. */

/** The keys other features read or refresh too. */
export {
  agentKindsKey,
  agentsListKey,
  agentTemplateKey,
  agentVersionsKey,
  myLimitsKey,
} from '@tai42/studio-sdk';

/** The installed skills a template may name (`GET /api/skills`). */
export const installedSkillsKey = ['agents', 'skills'] as const;

/** The deployment's template defaults (`GET /api/agent-defaults`). */
export const agentDefaultsKey = ['agents', 'defaults'] as const;
