/**
 * The Web chat panel of a web route's drill-in, contributed by the web channel's Studio plugin:
 * the two web routes and the entry gates its seed writes, and the words a frame stores before its
 * shot.
 *
 * - entry-gate — the drill-in of the seeded `relay` web route: the web channel's "Web chat"
 *   panel's entry-gate section, gate on, with its one `launch` code row.
 * - entry-gate-empty — the drill-in of the seeded `relay-open` web route: the panel's "No entry
 *   codes" state.
 * - entry-gate-mint — the panel's shown-once mint dialog on `relay-open`, after a real mint (the
 *   fresh code and its chat link).
 * - entry-gate-unavailable — the panel's "Entry gate unavailable" card, via the real `GET
 *   /api/plugins` answer with the web channel's mounts emptied.
 * - web-words — the same panel's words section on `relay`, with the route's own words for its
 *   entry-refused page and its busy sentence stored through the real words door.
 */
import { DEMO_KEY, STUDIO_URL, WAIT_TIMEOUT, deleteRecord } from '../shared/capture-target.mjs';

/** The two seeded web routes the entry-gate and words shots drill into, each texted at its own name
 * as its web identity: `ENTRY_GATE_ROUTE` gated with one live `launch` code,
 * `ENTRY_GATE_OPEN_ROUTE` ungated with none. The seed exports their names; there is no static
 * fallback. */
const ENTRY_GATE_ROUTE = process.env.STUDIO_ENTRY_GATE_ROUTE;
const ENTRY_GATE_OPEN_ROUTE = process.env.STUDIO_ENTRY_GATE_OPEN_ROUTE;

/** The web channel's entry-gate doors, keyed by a web route's identity. */
const ENTRY_GATE_DOORS = '/api/channels/web/gates';

/** The panel the web channel's Studio plugin contributes to a web route's drill-in: its
 * entry-gate and words sections. */
const WEB_CHAT_PANEL = 'section[aria-label="Web chat"]';

/** The web channel's words doors, keyed by a web route's identity. */
const WEB_WORDS_DOORS = '/api/channels/web/words';

/** The words the frames of the gated route store on it. */
const WEB_WORDS = {
  page: {
    entry_refused: { heading: 'Members only', text: 'Ask for a fresh link to join.' },
  },
  transport: { busy: 'One moment, please send that again.' },
};

/** Store `WEB_WORDS` as the web route `identity`'s whole words through the real words door. */
async function storeWebWords(page, identity) {
  const stored = await page.request.put(
    `${STUDIO_URL}${WEB_WORDS_DOORS}/${encodeURIComponent(identity)}`,
    { headers: { 'x-api-key': DEMO_KEY }, data: WEB_WORDS },
  );
  if (!stored.ok()) throw new Error(`storing the words on ${identity} failed (${stored.status()})`);
}

/** Revoke every live entry code on the web route `identity` through the real gate doors. */
async function revokeEntryCodes(page, identity) {
  const door = `${ENTRY_GATE_DOORS}/${encodeURIComponent(identity)}`;
  const gate = await page.request.get(`${STUDIO_URL}${door}`, {
    headers: { 'x-api-key': DEMO_KEY },
  });
  if (!gate.ok())
    throw new Error(`reading the entry gate on ${identity} failed (${gate.status()})`);
  for (const code of (await gate.json()).data.codes) {
    await deleteRecord(page, `${door}/codes/${encodeURIComponent(code.code_id)}`);
  }
}

export const AUTHED_FRAMES = [
  {
    // The entry-gate panel on the gated `relay` route: the "Require an entry code" box
    // ticked and the seeded `launch` code's row. Nondeterministic: the row's Created
    // instant is stamped when the seed mints the code, so it differs every run.
    // The words section under it draws a line only while the route has no words; `web-words`
    // stores them on this route, so they are stored first and both themes show the same.
    name: 'entry-gate',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_ROUTE'],
    wait: `${WEB_CHAT_PANEL} td:text-is("launch")`,
    setup: async (page) => {
      await storeWebWords(page, ENTRY_GATE_ROUTE);
    },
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
  {
    // The panel's words section on the gated `relay` route, its stored words loaded into
    // the form. The section sits under the entry-gate section, so the shot scrolls its
    // heading to the top of the view.
    name: 'web-words',
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_ROUTE)}`,
    seedVariables: ['STUDIO_ENTRY_GATE_ROUTE'],
    wait: `${WEB_CHAT_PANEL} input[value="Members only"]`,
    setup: async (page) => {
      await storeWebWords(page, ENTRY_GATE_ROUTE);
    },
    action: async (page) => {
      await page
        .locator(WEB_CHAT_PANEL)
        .getByRole('heading', { name: 'Words', exact: true })
        .evaluate((el) => {
          el.scrollIntoView({ block: 'start' });
        });
    },
  },
];

export const PUBLIC_FRAMES = [];
