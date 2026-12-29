/** The settings page's client: every read its tabs make, answered. */
import type { ApiClient, SandboxInfo } from '@tai42/api-client';
import { sandboxProfile } from '@tai42/test-support';
import { vi } from 'vitest';

const ROLE = {
  name: 'viewer',
  description: '',
  scopes: [],
  condition: null,
  base_tier: 'viewer',
  allow_all: false,
  grants: {},
};

const PROFILE = { description: '', env: { PLAIN: 'hello' }, secret_keys: [] };

export const ROBOT = {
  user_id: 'p-robot',
  display_name: 'Robot',
  kind: 'service',
  created_at: '2026-07-11T00:00:00Z',
  created_by: 'p-admin',
  disabled: false,
  role: 'viewer',
};

/** A sandbox whose provider enforces every tier under the ceiling `egress`. */
export function sandboxInfo(egress = 'egress'): SandboxInfo {
  return {
    present: true,
    module: 'tai42_sandbox',
    provider: 'test',
    policy: { durable: true, egress, isolation: 'container', scrub_transcript: false },
    prepared_environments: 0,
    sessions: 0,
    tiers_enforced: ['none', 'internal', 'egress'],
    egress_allow_list: false,
  };
}

/** Versions 1 to 3 over `body`, the second current. */
const history = (body: unknown) =>
  [1, 2, 3].map((version) => ({
    version,
    body,
    tags: [],
    created_at: '2026-07-21T00:00:01Z',
    is_current: version === 2,
  }));

/** A settings group of one integer field. */
const SETTINGS_GROUP = {
  name: 'AppSettings',
  module: 'tai42_app.settings',
  qualname: 'tai42_app.settings.AppSettings',
  fields: [
    {
      name: 'port',
      env_var: 'TAI_PORT',
      accepted_env_vars: ['TAI_PORT'],
      key_material: false,
      names_stored_refs: false,
      reload_class: 'hot',
      type: 'integer',
      default: 8000,
      required: false,
      secret: false,
      description: null,
      nested_group: null,
      default_namespace_var: null,
      own_of: null,
      value: 100,
      value_source: 'stored',
    },
  ],
};

/** A route a role's level governs. */
const TOOLS_ROUTE = {
  path: '/api/tools',
  methods: ['GET'],
  mapped: null,
  action: 'read',
  role_reach: 'level',
  tags: ['tools'],
  summary: '',
  declared_public: false,
};

/** Every read the page's tabs and their dialogs make, with `over`. */
export function pageClient(over: Partial<Record<keyof ApiClient, unknown>>): ApiClient {
  const read = (answer: unknown) => vi.fn(() => Promise.resolve(answer));
  return {
    getConfigMode: read({ config_mode: 'env-file', read_only: false }),
    getSettingsSchema: read({ groups: [SETTINGS_GROUP] }),
    getEnvConfig: read({ env: { PLAIN: 'hello' }, secret_keys: [] }),
    listSettingsProfiles: read([{ name: 'prod', description: '' }]),
    getSettingsProfile: read(PROFILE),
    diffSettingsProfile: read({
      added: [],
      removed: [],
      changed: [],
      recycle_keys: [],
    }),
    listSettingsProfileVersions: read(history(PROFILE)),
    getSettingsProfileVersion: vi.fn((_name: string, version: number) =>
      Promise.resolve(history(PROFILE).find((entry) => entry.version === version)),
    ),
    listTokensPayload: read([
      {
        condition: null,
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
      },
    ]),
    listScopes: read({
      'https://a.com': 'admin',
      'https://b.com': 'relay',
      'https://c.com': 'relay',
    }),
    getAuthCapabilities: read({ mintable: true, providers: [] }),
    listPolicyVersions: read(history({ scopes: ['admin'] })),
    listTemplates: read([]),
    listAuthRoutes: read([TOOLS_ROUTE]),
    listPublicRoutes: read([]),
    listSubMcp: read({}),
    listPrincipals: read([ROBOT]),
    listSandboxProfiles: read({ items: [sandboxProfile()] }),
    getSandbox: read(sandboxInfo()),
    getMyLimits: read({ share_with_everyone: true }),
    listRoles: read([ROLE]),
    listRoleVersions: read({ versions: history(ROLE), audit: [] }),
    listTeamThings: read({
      items: [{ kind: 'presets', name: 'digest', owner: 'p-robot', enabled: true }],
      next: null,
    }),
    listMembers: read({ members: [], invites: [] }),
    ...over,
  } as unknown as ApiClient;
}
