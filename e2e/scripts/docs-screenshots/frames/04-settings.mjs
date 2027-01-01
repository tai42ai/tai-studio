/**
 * The Settings screen: the settings schema the server derives, and the settings profile and the
 * sandbox profile its seed writes. The worker-recycle reports are forced, since the demo stack runs bare.
 *
 * - settings — the config workbench from `GET /api/config/*` (settings schema).
 * - profiles — the Settings page's Profiles tab: the seeded `production` profile row (name +
 *   description) from `GET /api/config/profiles`. The action switches to the tab and waits on
 *   that row.
 * - settings-sandbox-profiles — the Settings page's Sandbox profiles tab: the deployment's
 *   `default` and the seeded `short-jobs`, with its own limits, from `GET /api/sandbox/profiles`.
 * - settings-service-principals — the Settings page's Service principals tab over a forced
 *   principals listing: two service principals, one with no role and disabled (forced).
 * - settings-access — the API keys tab's "Access control" card (the scopes mapper): the scope
 *   zones, the Unassigned bucket of unmapped routes, and the Public zone with its note, captured
 *   as the whole card.
 * - profile-apply-recycle-stopped — the profile apply report for a recycle roll that stopped (a
 *   forced apply response): the recycle rows, the stop panel, and the workers the server names as
 *   still awaiting a restart.
 * - backup-restore-recycle-stopped — the Backup tab's import report for an env-section restore
 *   whose recycle roll stopped (a forced import response): the section row, the workers the
 *   server names as still awaiting a restart, and the recycle rows with the stop panel, captured
 *   as the whole Import card.
 * - backup-export-section-errors — the Backup tab's Export card after an export whose document
 *   names a failed section (a forced export answer): the file still downloads, and the warning
 *   names the section with its message.
 * - settings-env-recycle — the Environment tab after a save that rolled a worker recycle (a
 *   forced save response: the docs-demo stack runs bare): the recycle rows, captured as the whole
 *   Environment variables card.
 * - mint-claim-link — the minted-key dialog's claim-link QR step (full key), driven from the
 *   API-keys tab through the mint flow.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { deleteRecord, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

/** The API key the `mint-claim-link` frame creates and its teardown deletes. */
const CLAIM_LINK_KEY_ID = 'svc-demo';

/** The forced principals listing the `settings-service-principals` frame renders. */
const DOCS_PRINCIPALS = [
  {
    user_id: 'svc-alerts-relay',
    kind: 'service',
    display_name: 'Alerts relay',
    created_at: '2026-07-11T00:00:00Z',
    created_by: 'p-docs',
    disabled: false,
    role: 'editor',
  },
  {
    user_id: 'svc-nightly-export',
    kind: 'service',
    display_name: 'Nightly export',
    created_at: '2026-07-12T00:00:00Z',
    created_by: 'p-docs',
    disabled: true,
    role: null,
  },
  {
    user_id: 'p-docs',
    kind: 'human',
    display_name: 'Member',
    created_at: '2026-07-10T00:00:00Z',
    created_by: null,
    disabled: false,
    role: 'admin',
  },
];

/** The stored environment the `settings-env-recycle` scene's tab reads (forced, so the
 * shot frames rows rather than the demo stack's empty store). */
const ENV_SAVE_STORED = {
  env: {
    LOG_LEVEL: 'info',
    TAI_BUS_HEARTBEAT_TTL: '7',
    TAI_TOOL_RUNS_SHUTDOWN_DRAIN_SECONDS: '90',
  },
  secret_keys: [],
  deployment_keys: [],
};

/** The forced response of an Environment-tab save that rolled a worker recycle (the
 * `settings-env-recycle` scene): two backend workers recycled onto fresh lives and the
 * writer's own deferred self-exit. Names only, as the server sends. */
const ENV_SAVE_RECYCLE_ROLL = {
  status: 'ok',
  env_keys: 4,
  awaiting_respawn: [],
  fanout: { mode: 'local-only', note: 'no worker bus configured; only this worker reloaded' },
  recycle: {
    recycle: [
      {
        name: 'backend-1',
        kind: 'backend',
        status: 'recycled',
        generation_before: 3,
        keys: ['TAI_BUS_HEARTBEAT_TTL'],
        detail: null,
      },
      {
        name: 'backend-2',
        kind: 'backend',
        status: 'recycled',
        generation_before: 1,
        keys: ['TAI_BUS_HEARTBEAT_TTL'],
        detail: null,
      },
      {
        name: 'serve-1',
        kind: 'serve',
        status: 'self-deferred',
        generation_before: 2,
        keys: ['TAI_BUS_HEARTBEAT_TTL'],
        detail: null,
      },
    ],
    skipped: [],
    fresh: [
      { name: 'backend-1', kind: 'backend', generation: 4 },
      { name: 'backend-2', kind: 'backend', generation: 2 },
    ],
    recycle_stopped: null,
  },
  roll_deferred: false,
  roll_deferred_to: null,
  span_release_error: null,
};

/** The backup document the `backup-restore-recycle-stopped` scene uploads: one `env`
 * section (names only matter; the forced import response stands in for the restore). */
const BACKUP_RESTORE_DOCUMENT = {
  version: 1,
  created_at: '2026-01-01T00:00:00Z',
  sections: { env: { TAI_BUS_HEARTBEAT_TTL: '20' } },
};

/** The forced response of that restore (the docs-demo stack runs bare, where a
 * recycle-class restore is refused): one backend recycled, the roll stopped at the next,
 * and the server's verdict naming the workers still awaiting a restart. */
const BACKUP_RESTORE_STOPPED = {
  ok: true,
  sections: {
    env: {
      created: 0,
      updated: 1,
      skipped: 0,
      errors: [],
      details: {},
      fanout: {
        mode: 'fleet',
        op: 'reload_config',
        reachable: true,
        local_only: false,
        results: [
          {
            name: 'serve-1',
            outcome: 'applied',
            payload: { status: 'ok', env_keys: 1, awaiting_respawn: ['TAI_BUS_HEARTBEAT_TTL'] },
            error: null,
            detail: null,
          },
        ],
        error: null,
      },
      recycle: {
        recycle: [
          {
            name: 'backend-1',
            kind: 'backend',
            status: 'recycled',
            generation_before: 3,
            keys: ['TAI_BUS_HEARTBEAT_TTL'],
            detail: null,
          },
          {
            name: 'backend-2',
            kind: 'backend',
            status: 'timed-out',
            generation_before: 1,
            keys: ['TAI_BUS_HEARTBEAT_TTL'],
            detail: 'its old life was still present after 90s',
          },
        ],
        skipped: [],
        fresh: [{ name: 'backend-1', kind: 'backend', generation: 4 }],
        recycle_stopped: {
          kind: 'backend',
          name: 'backend-2',
          detail: 'its old life was still present after 90s',
        },
      },
      awaiting_respawn: [
        { name: 'backend-2', keys: ['TAI_BUS_HEARTBEAT_TTL'] },
        { name: 'serve-1', keys: ['TAI_BUS_HEARTBEAT_TTL'] },
      ],
      roll_deferred: false,
      roll_deferred_to: null,
      span_release_error: null,
    },
  },
};

/** The forced export answer of the `backup-export-section-errors` scene: the document
 * with one section exported and the `storage` section named, with its message, in its
 * `errors` map (the docs-demo storage backend fails no read on demand). */
const BACKUP_EXPORT_SECTION_ERRORS = {
  version: 1,
  created_at: '2026-01-01T00:00:00Z',
  sections: { env: { TAI_BUS_HEARTBEAT_TTL: '20' } },
  errors: { storage: 'storage read failed: connection refused' },
};

/** The forced response of a profile apply whose recycle roll stopped (the
 * `profile-apply-recycle-stopped` scene): one backend recycled, the roll stopped at the
 * next, and the server's verdict naming the workers still awaiting a restart. */
const PROFILE_APPLY_STOPPED = {
  hot: ['LOG_LEVEL'],
  recycle: [
    {
      name: 'backend-1',
      kind: 'backend',
      status: 'recycled',
      generation_before: 3,
      keys: ['TAI_BUS_HEARTBEAT_TTL'],
      detail: null,
    },
    {
      name: 'backend-2',
      kind: 'backend',
      status: 'timed-out',
      generation_before: 1,
      keys: ['TAI_BUS_HEARTBEAT_TTL'],
      detail: 'its old life was still present after 90s',
    },
  ],
  skipped: [],
  fresh: [{ name: 'backend-1', kind: 'backend', generation: 4 }],
  refused: [],
  recycle_stopped: {
    kind: 'backend',
    name: 'backend-2',
    detail: 'its old life was still present after 90s',
  },
  awaiting_respawn: [
    { name: 'backend-2', keys: ['TAI_BUS_HEARTBEAT_TTL'] },
    { name: 'serve-1', keys: ['TAI_BUS_HEARTBEAT_TTL'] },
  ],
  fanout: {
    mode: 'fleet',
    op: 'reload_config',
    reachable: true,
    local_only: false,
    results: [
      {
        name: 'serve-1',
        outcome: 'applied',
        payload: { status: 'ok', env_keys: 1, awaiting_respawn: ['TAI_BUS_HEARTBEAT_TTL'] },
        error: null,
        detail: null,
      },
    ],
    error: null,
  },
  roll_deferred: false,
  roll_deferred_to: null,
  span_release_error: null,
};

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  { name: 'settings', path: '/settings', wait: 'text=LoggingSettings' },
  {
    // The Settings page's Profiles tab. The Settings tab renders first (its
    // `LoggingSettings` schema is the page's populated signal); the action then clicks
    // the Profiles tab (role=tab, same pattern as mint-claim-link's "API keys" click)
    // and waits on the seeded `production` profile's row so the shot frames the
    // populated profiles table, never an empty tab. Deterministic — the row (name +
    // description, one secret-marked env key) comes entirely from the pinned seed, so
    // NO `nondeterministic` flag.
    name: 'profiles',
    path: '/settings',
    wait: 'text=LoggingSettings',
    action: async (page) => {
      await page.getByRole('tab', { name: 'Profiles', exact: true }).click();
      await page
        .locator('[data-testid="profile-row-production"]')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The Sandbox profiles tab: the deployment's `default`, every limit the provider's or the
    // person's, beside the seeded profile that sets its own. Both rows come from the live list.
    name: 'settings-sandbox-profiles',
    path: '/settings',
    wait: 'text=LoggingSettings',
    action: async (page) => {
      await page.getByRole('tab', { name: 'Sandbox profiles' }).click();
      await page
        .getByRole('rowheader', { name: 'short-jobs' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The Service principals tab: the principals no person is behind, beside the keys they
    // hold. The listing is forced (two service principals, one with no role and disabled,
    // and a person the tab does not list) so the frame is the same on every run.
    name: 'settings-service-principals',
    path: '/settings',
    wait: 'text=LoggingSettings',
    setup: async (page) => {
      await stubGet(page, '/api/auth/principals', DOCS_PRINCIPALS);
    },
    action: async (page) => {
      await page.getByRole('tab', { name: 'Service principals' }).click();
      await page
        .getByRole('rowheader', { name: 'Alerts relay' })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The profile apply report for a recycle roll that stopped: the shared recycle rows
    // (one recycled backend, the backend the roll stopped at with its reason), the stop
    // panel, and the server's verdict — the workers still awaiting a restart — in the fleet
    // report's restart panel. The diff is the live seeded `production` profile's; the apply's
    // response is the forced payload below (the docs-demo stack runs bare, where a
    // recycle-class apply is refused). The dialog is captured whole.
    name: 'profile-apply-recycle-stopped',
    path: '/settings',
    wait: 'text=LoggingSettings',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/config/profiles/production/apply',
        (route) => route.fulfill({ json: { data: PROFILE_APPLY_STOPPED } }),
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: 'Profiles', exact: true }).click();
      await page.getByRole('button', { name: 'Apply profile production' }).click();
      const apply = page.getByRole('button', { name: 'Apply profile', exact: true });
      await apply.waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page
        .locator('button:enabled', { hasText: /^Apply profile$/ })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await apply.click();
      await page
        .locator('[data-testid="recycle-stopped"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // The API keys tab's "Access control" card: the scopes mapper with its scope zones,
    // the Unassigned bucket (every unmapped route the server lists) and the Public zone
    // with its note. The card is far taller than the viewport, so `frame` captures the
    // whole card rather than a viewport slice. The action waits on the Public zone's
    // note, the last thing the card renders once its three reads have settled.
    // Deterministic: every zone comes from the boot's route table and seeded mappings,
    // so NO `nondeterministic` flag.
    name: 'settings-access',
    path: '/settings',
    wait: 'text=LoggingSettings',
    action: async (page) => {
      await page.getByRole('tab', { name: 'API keys' }).click();
      await page
        .getByText('Public routes are served without API-key authentication')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Access control', level: 3 }) }),
  },
  {
    // The Environment tab after a save that rolled a worker recycle: the shared recycle
    // rows (a recycled backend joined onto its fresh life, the writer's own self-deferred
    // line). The docs-demo stack runs bare, where a recycle-class save is refused, so the
    // save's response is the forced roll payload below, and the stored env the tab reads is
    // forced too, so the rows never depend on the seeded env. The action opens the tab, saves,
    // and waits for the "Worker recycle" region; the Environment variables card is
    // captured whole. Deterministic — the rows come entirely from the forced payload.
    name: 'settings-env-recycle',
    path: '/settings',
    wait: 'text=LoggingSettings',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/config/env',
        async (route) => {
          if (route.request().method() !== 'POST') {
            await route.fulfill({ json: { data: ENV_SAVE_STORED } });
            return;
          }
          await route.fulfill({ json: { data: ENV_SAVE_RECYCLE_ROLL } });
        },
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: 'Environment' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await page
        .getByRole('region', { name: 'Worker recycle' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Environment variables', level: 3 }) }),
  },
  {
    // The Backup tab's import report after an env-section restore whose recycle roll
    // stopped: the section row, the restart list the server's verdict names, and the
    // recycle rows with the stop panel. The import response is the forced payload above
    // (the docs-demo stack runs bare, where a recycle-class restore is refused); the
    // uploaded document is the synthetic one beside it. The Import card is captured whole.
    name: 'backup-restore-recycle-stopped',
    path: '/settings',
    wait: 'text=LoggingSettings',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/backup/import',
        (route) => route.fulfill({ json: { data: BACKUP_RESTORE_STOPPED } }),
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: 'Backup' }).click();
      await page.getByLabel('Backup file').setInputFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(BACKUP_RESTORE_DOCUMENT)),
      });
      await page.getByRole('button', { name: 'Import selected' }).click();
      await page
        .locator('[data-testid="recycle-stopped"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Import', level: 3 }) }),
  },
  {
    // The Backup tab's Export card after an export whose document names a failed
    // section: the file still downloads, and the warning under the section checklist
    // names the `storage` section with its message. The export answer is the forced
    // document above; the section checklist is live. The Export card is captured whole.
    name: 'backup-export-section-errors',
    path: '/settings',
    wait: 'text=LoggingSettings',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/backup/export',
        (route) => route.fulfill({ json: BACKUP_EXPORT_SECTION_ERRORS }),
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: 'Backup' }).click();
      const download = page.waitForEvent('download', { timeout: WAIT_TIMEOUT });
      await page.getByRole('button', { name: 'Export backup' }).click();
      await download;
      await page
        .locator('[data-testid="export-section-errors"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Export', level: 3 }) }),
  },
  {
    // The mint → claim-link flow: driven with the FULL key (only a full/mintable
    // projection shows the create control), the shot frames the minted-key dialog's
    // QR step. The action opens the API-keys tab, mints a key, then turns it into a
    // one-time claim link; it waits on the rendered QR svg.
    //
    // Nondeterministic: the QR encodes a freshly-minted random token every run, so the
    // automated pipeline skips it (SKIP_NONDETERMINISTIC_SHOTS) to avoid churny diffs on
    // every run; it is recaptured only on a manual full run when the dialog UI changes.
    name: 'mint-claim-link',
    nondeterministic: true,
    path: '/settings',
    wait: 'text=LoggingSettings',
    action: async (page) => {
      await page.getByRole('tab', { name: 'API keys' }).click();
      await page.getByRole('button', { name: 'Create key' }).click();
      await page.getByLabel('Key user ID').fill(CLAIM_LINK_KEY_ID);
      await page.getByLabel('Description').fill('Demo service key');
      // Grant the boot's one route-mapped scope (`studio`). A key with no scope and no
      // condition is no policy at all, so the claim-link door refuses it as "not a valid
      // API key"; the minted key must carry a real grant for the QR step to render.
      await page
        .getByRole('dialog', { name: 'Create API key' })
        .getByRole('group', { name: 'Scopes' })
        .getByRole('checkbox', { name: 'studio', exact: true })
        .click();
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      await page.getByRole('button', { name: 'Create claim link (QR)' }).click();
      await page
        .locator('[data-testid="claim-link-qr"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    teardown: (page) => deleteRecord(page, `/api/auth/api-keys/${CLAIM_LINK_KEY_ID}`),
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
