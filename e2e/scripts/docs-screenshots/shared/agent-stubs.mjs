/** Forced agent templates and kinds, and the caller's own limits. */
/** @import { Page } from '@playwright/test' */
import { stubGet } from './route-stubs.mjs';

/** A private agent template of the explorer's, the one the editor frames open. */
export const STATUS_DIGEST_TEMPLATE = {
  name: 'status-digest',
  kind: 'echo',
  version: 3,
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
};

/** The agent templates the agents explorer frame draws (forced: the demo seeds one). */
export const AGENT_TEMPLATES = [
  STATUS_DIGEST_TEMPLATE,
  {
    name: 'release-notes',
    kind: 'echo',
    version: 1,
    owner: 'alice',
    visibility: 'shared',
    shared_with: '*',
    enabled: true,
  },
  {
    name: 'alert-relay',
    kind: 'echo',
    version: 2,
    owner: 'alice',
    visibility: 'shared',
    shared_with: ['bob', 'carol', 'dave'],
    enabled: true,
  },
];

/**
 * Serve the agent kinds: `echo` alone.
 *
 * @param {Page} page
 */
export async function stubAgentKinds(page) {
  await stubGet(page, '/api/agent-kinds', {
    items: [
      {
        name: 'echo',
        description: 'Answers each turn with its input.',
        capabilities: { custom_image: false, images: false, structured_output: false },
        kind_settings_schema: {},
        skills_path: 'skills',
        signin_connector: null,
      },
    ],
    total: 1,
  });
}

/**
 * Serve the agent templates, the kinds and the caller's limits.
 *
 * @param {Page} page
 */
export async function stubAgentTemplates(page) {
  await stubGet(page, '/api/agents', { items: AGENT_TEMPLATES, total: AGENT_TEMPLATES.length });
  await stubAgentKinds(page);
  await stubOwnLimits(page, 1);
}

/**
 * Serve the caller's own limits with `openSessions` of its five sessions open.
 *
 * @param {Page} page
 * @param {number} openSessions
 */
export async function stubOwnLimits(page, openSessions) {
  await stubGet(page, '/api/me/limits', {
    max_open_sessions: { limit: 5, used: openSessions },
    max_agents: { limit: 20, used: 3 },
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: { limit: 20, used: 0 },
    max_apps: { limit: 5, used: 0 },
    max_publication_version_bytes: 104857600,
    publish_not_live: true,
  });
}
