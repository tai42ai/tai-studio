/**
 * The Web chat panel of a web route's drill-in, contributed by the web channel's Studio plugin:
 * the two web routes and the entry gates its seed writes.
 *
 * - entry-gate — the drill-in of the seeded `relay` web route: the web channel's "Web chat"
 *   panel's entry-gate section, gate on, with its one `launch` code row.
 * - entry-gate-empty — the drill-in of the seeded `relay-open` web route: the panel's "No entry
 *   codes" state.
 * - entry-gate-mint — the panel's shown-once mint dialog on `relay-open`, after a real mint (the
 *   fresh code and its chat link).
 * - entry-gate-unavailable — the panel's "Entry gate unavailable" card, via the real `GET
 *   /api/plugins` answer with the web channel's mounts emptied.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { deleteRecord, DEMO_KEY, STUDIO_URL, WAIT_TIMEOUT } from '../shared/capture-target.mjs';

/** The two seeded web routes the entry-gate shots drill into, each texted at its own name as its
 * web identity: `ENTRY_GATE_ROUTE` gated with one live `launch` code,
 * `ENTRY_GATE_OPEN_ROUTE` ungated with none. The seed exports their names; an empty one is a
 * variable left unset, which stops a run that holds a frame reading it. */
const ENTRY_GATE_ROUTE = process.env.STUDIO_ENTRY_GATE_ROUTE ?? '';
const ENTRY_GATE_OPEN_ROUTE = process.env.STUDIO_ENTRY_GATE_OPEN_ROUTE ?? '';

/** The web channel's entry-gate doors, keyed by a web route's identity. */
const ENTRY_GATE_DOORS = '/api/channels/web/gates';

/** The panel the web channel's Studio plugin contributes to a web route's drill-in. */
const WEB_CHAT_PANEL = 'section[aria-label="Web chat"]';

/**
 * Revoke every live entry code on the web route `identity` through the real gate doors.
 *
 * @param {Page} page
 * @param {string} identity
 */
async function revokeEntryCodes(page, identity) {
  const door = `${ENTRY_GATE_DOORS}/${encodeURIComponent(identity)}`;
  const gate = await page.request.get(`${STUDIO_URL}${door}`, {
    headers: { 'x-api-key': DEMO_KEY },
  });
  if (!gate.ok())
    throw new Error(`reading the entry gate on ${identity} failed (${gate.status()})`);
  /** @type {{ data: { codes: { code_id: string }[] } }} */
  const { data } = await gate.json();
  for (const code of data.codes) {
    await deleteRecord(page, `${door}/codes/${encodeURIComponent(code.code_id)}`);
  }
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The entry-gate panel on the gated `relay` route: the "Require an entry code" box
    // ticked and the seeded `launch` code's row. Nondeterministic: the row's Created
    // instant is stamped when the seed mints the code, so it differs every run.
    name: 'entry-gate',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_ROUTE'],
    wait: `${WEB_CHAT_PANEL} td:text-is("launch")`,
  },
  {
    // The panel on the ungated `relay-open` route, which holds no code.
    name: 'entry-gate-empty',
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_OPEN_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_OPEN_ROUTE'],
    wait: `${WEB_CHAT_PANEL} >> text=No entry codes`,
  },
  {
    // The shown-once mint dialog on `relay-open`, after a real mint through the panel.
    // Nondeterministic: the minted code (and the chat link carrying it) is fresh each run.
    name: 'entry-gate-mint',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_OPEN_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_OPEN_ROUTE'],
    wait: `${WEB_CHAT_PANEL} >> text=No entry codes`,
    action: async (page) => {
      await page.locator(WEB_CHAT_PANEL).getByRole('button', { name: 'Mint entry code' }).click();
      const dialog = page.getByRole('dialog', { name: 'Mint entry code' });
      await dialog.getByRole('button', { name: 'Mint code' }).click();
      await dialog
        .getByText('This code is shown once', { exact: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    teardown: (page) => revokeEntryCodes(page, ENTRY_GATE_OPEN_ROUTE),
  },
  {
    // The panel's unavailable card: the real `GET /api/plugins` answer with the web
    // channel's `mounts` emptied, so its plugin registers with no gate route to call (the
    // live boot always mounts the web channel's doors).
    name: 'entry-gate-unavailable',
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_ROUTE'],
    wait: `${WEB_CHAT_PANEL} >> text=Entry gate unavailable`,
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/plugins',
        async (route) => {
          const response = await route.fetch();
          /** @type {{ data: { name: string, mounts: object }[] }} */
          const body = await response.json();
          const channelWeb = body.data.find((entry) => entry.name === 'tai42_channel_web');
          if (channelWeb === undefined) {
            throw new Error('entry-gate-unavailable: GET /api/plugins lists no tai42_channel_web');
          }
          channelWeb.mounts = {};
          await route.fulfill({ response, json: body });
        },
      );
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
