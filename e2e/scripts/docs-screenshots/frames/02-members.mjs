/**
 * The Members screen: the runner's seeded membership, over the accounts provider's declared
 * member actions. The dialogs open over forced reads.
 *
 * - members — the generic Members directory (`GET /api/auth/members` + `GET
 *   /api/auth/member-actions`): the People table beside the Pending invitations table, each row
 *   naming its provider in the Source column and its actions joined from the declared catalog,
 *   populated by the runner's member-action seed.
 * - members-limits — a member's "Limits…" dialog over a stubbed person read: its rows, each
 *   setting's default shown in it (forced).
 * - members-team-things — a member's "Team things…" dialog over a stubbed view: one private and
 *   one disabled thing with their states (forced).
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { fitInDialogBody } from '../shared/form-acts.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

// The Members People table's "Mixed roles" badge reads a person whose logins hold different
// roles. The demo's accounts provider holds one login per person, so the live directory is
// fetched and answered with one forced member row added: two logins, one `viewer` and one
// `admin`, so the row carries no single role. It reuses a live member row's action keys, so its
// actions render as every other row's do.
/** @param {{ members: { action_keys: string[] }[] }} directory */
function withMixedRolesMember(directory) {
  const template =
    directory.members.find((row) => row.action_keys.length > 0) ?? directory.members[0];
  if (template === undefined)
    throw new Error('members scene: the live directory has no member row');
  return {
    ...directory,
    members: [
      ...directory.members,
      {
        ...template,
        id: 'demo-mixed-roles',
        email: 'dorothy.vaughan@demo.tai',
        role: null,
        principals: [
          { user_id: 'usr-demo-login-1', display_name: 'Dorothy', disabled: false, role: 'viewer' },
          {
            user_id: 'usr-demo-login-2',
            display_name: 'Dorothy (lab)',
            disabled: false,
            role: 'admin',
          },
        ],
        disabled: false,
      },
    ],
  };
}

/** The member the Members frames open their dialogs on (forced). */
const DOCS_MEMBER = {
  id: 'm-docs',
  email: 'member@example.com',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-docs', display_name: 'Member', disabled: false, role: 'editor' }],
  disabled: false,
  handle: 'handle-m-docs',
  provider_name: 'Local',
  action_keys: [],
};

/** `DOCS_MEMBER`'s limits: no override, the deployment's defaults in effect. */
const DOCS_MEMBER_LIMITS = {
  person: 'm-docs',
  override: {
    max_open_sessions: null,
    max_agents: null,
    max_lifetime_seconds: null,
    network_reach: null,
    environment_reach: null,
    share_with_everyone: null,
    max_publications: null,
    max_apps: null,
    max_publication_version_bytes: null,
    publish_not_live: null,
  },
  defaults: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 604800,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: 20,
    max_apps: 5,
    max_publication_version_bytes: 268435456,
    publish_not_live: false,
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 604800,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: 20,
    max_apps: 5,
    max_publication_version_bytes: 268435456,
    publish_not_live: false,
  },
};

/** `DOCS_MEMBER`'s things the administrator's view lists: one private, one disabled. */
const DOCS_TEAM_THINGS = [
  { kind: 'schedules', name: 'nightly-digest', owner: 'p-docs', enabled: true },
  { kind: 'presets', name: 'status-summary', owner: 'p-docs', enabled: false },
];

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // A member's "Limits…" dialog: its rows, each with its deployment default shown in
    // it, and the lines under the largest version, the network reach, the environment
    // reach and the two switches. The members list and the person's limits are stubbed;
    // nothing is saved.
    name: 'members-limits',
    path: '/members',
    wait: 'button:has-text("Limits…")',
    setup: async (page) => {
      await stubGet(page, '/api/auth/members', { members: [DOCS_MEMBER], invites: [] });
      await stubGet(page, `/api/limits/${DOCS_MEMBER.id}`, DOCS_MEMBER_LIMITS);
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Limits…' }).click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByRole('checkbox', { name: 'Share with everyone' })
        .waitFor({ state: 'visible', timeout: 8000 });
      await fitInDialogBody(
        page,
        dialog.getByRole('heading', { name: 'Limits for' }),
        dialog.getByRole('button', { name: 'Save' }),
      );
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // A member's "Team things…" dialog: one private thing and one disabled thing, each
    // with its kind, owner and state. The members list and the view are stubbed.
    name: 'members-team-things',
    path: '/members',
    wait: 'button:has-text("Team things…")',
    setup: async (page) => {
      await stubGet(page, '/api/auth/members', { members: [DOCS_MEMBER], invites: [] });
      await stubGet(page, '/api/ownership/team-things', { items: DOCS_TEAM_THINGS, next: null });
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Team things…' }).click();
      await page.getByRole('dialog').getByText('nightly-digest').waitFor({ state: 'visible' });
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // The generic Members directory (`/members`): the People table — the deployment's
    // people aggregated across every accounts provider by `GET /api/auth/members` — beside
    // the Pending invitations table, each row naming its provider in the Provider column and
    // its actions joined from the declared `GET /api/auth/member-actions` catalog. The runner seeds a realistic membership (an
    // admin owner + an active editor and viewer + a pending invite) before capture, so both
    // tables are populated; the forced row above adds a person whose logins hold different
    // roles. Waits on the seeded owner's People row, and the action requires the seeded
    // pending invite row and the forced row's "Mixed roles" badge so every state is framed.
    name: 'members',
    path: '/members',
    wait: 'text=ada.lovelace@demo.tai',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/auth/members',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          await route.fulfill({
            response,
            json: { ...body, data: withMixedRolesMember(body.data) },
          });
        },
      );
    },
    action: async (page) => {
      await page
        .locator('[data-testid="mixed-roles-badge"]')
        .waitFor({ state: 'visible', timeout: 8000 });
      await page
        .locator('[data-testid="invite-row"]')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
