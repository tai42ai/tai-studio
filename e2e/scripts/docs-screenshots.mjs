/**
 * docs-screenshots.mjs — capture Studio screenshots for the docs + README.
 *
 * ISOLATED CAPTURE TOOLING (not part of the Playwright test suite). It drives a
 * SKELETON THAT IS ALREADY RUNNING and serving the built Studio SPA, so it does
 * NOT use playwright.config.ts's `webServer`. The one-command runner
 * (`e2e/scripts/docs-screenshots.sh`) builds the SPA, boots the DOCS-DEMO backend
 * (`e2e/docs-demo/manifest.yml`) and then runs this script; do
 * NOT invoke it by hand — see that runner's header for the full recipe and the
 * rerun command.
 *
 * Every image is a REAL capture of the REAL running Studio. Viewport is pinned at
 * 1440x900 and each page is captured in BOTH light and dark themes. The Studio's
 * `useTheme` seeds its initial theme from `prefers-color-scheme`, so the browser
 * context's `colorScheme` selects the theme with no UI clicks. A frame that creates a
 * record on the running backend deletes it after its shot (`teardown`); the web words
 * stay, stored alike by the two frames that show them. The runs that tool calls record
 * stay too, so the Dashboard counts more of them in the second theme.
 *
 * PAGE SET — the core Studio screens, each populated by the docs-demo backend. Each
 * `wait` selector asserts POPULATED content (a real row, card, chart, or result),
 * and every capture is guarded against the shared loud `ErrorState`
 * ("Something went wrong"): a page that renders one FAILS the run rather than
 * shipping a broken shot. Where a screen has a secondary populated signal (a
 * chart AND a breakdown, a health badge AND the kinds table), `action` waits for it too.
 *   - tools      — the tool list from `GET /api/tools` (demo/builtin tools).
 *   - tool-run   — `studio_demo_form`'s schema-driven auto-form, filled + run, so
 *                  the shot shows a populated result card (never a required-field
 *                  validation error). The auto-form is used rather than
 *                  `studio_demo_echo`'s plugin panel because it is the form most tools
 *                  have, and it needs no plugin.
 *   - tool-run-in-flight — the same auto-form, filled + run, with the run's POST held
 *                  unanswered: the Run button holds its pending state ("Running…").
 *   - tool-run-attach — `model_call`'s run panel at its attachments field: an image link
 *                  added through the typed entry as its "Image URL" chip, then a link of
 *                  another scheme the entry refuses, its refusal line under it.
 *   - settings   — the config workbench from `GET /api/config/*` (settings schema).
 *   - profiles   — the Settings page's Profiles tab: the seeded `production` profile
 *                  row (name + description) from `GET /api/config/profiles`. The action
 *                  switches to the tab and waits on that row.
 *   - settings-service-principals — the Settings page's Service principals tab over a
 *                  forced principals listing: two service principals, one with no role and
 *                  disabled (forced).
 *   - settings-access — the API keys tab's "Access control" card (the scopes mapper):
 *                  the scope zones, the Unassigned bucket of unmapped routes, and the Public
 *                  zone with its note, captured as the whole card.
 *   - profile-apply-recycle-stopped — the profile apply report for a recycle roll that
 *                  stopped (a forced apply response): the recycle rows, the stop panel, and
 *                  the workers the server names as still awaiting a restart.
 *   - backup-restore-recycle-stopped — the Backup tab's import report for an env-section
 *                  restore whose recycle roll stopped (a forced import response): the section
 *                  row, the workers the server names as still awaiting a restart, and the
 *                  recycle rows with the stop panel, captured as the whole Import card.
 *   - backup-export-section-errors — the Backup tab's Export card after an export whose
 *                  document names a failed section (a forced export answer): the file still
 *                  downloads, and the warning names the section with its message.
 *   - settings-env-recycle — the Environment tab after a save that rolled a worker
 *                  recycle (a forced save response: the docs-demo stack runs bare): the
 *                  recycle rows, captured as the whole Environment variables card.
 *   - agents     — the agents explorer over three agent templates (`GET /api/agents`, forced:
 *                  the demo seeds one): their kinds, active versions and sharing.
 *   - agent-skills-picker — a new agent's *Skills* picker open over its two groups, the
 *                  installed skills (`GET /api/skills`, forced: the demo installs none) and the
 *                  folders of the caller's stored files (forced), the installed skills' place left out.
 *   - agent-skills — a saved agent's *Skills* section: an installed skill pinned at an older
 *                  version than the one installed ("installed · v1.0.0 · saves as v1.2.0"), an
 *                  installed skill chosen in the edit, and a folder of stored files.
 *   - agent-kind-folders — a new agent's *Kind folders* section with a folder chosen, its
 *                  picker open over its one group, *Your folders*.
 *   - sessions   — the sessions list over three sessions in three states, one opened by a route,
 *                  one by a schedule and one forked (`GET /api/sessions`, forced: a live one is
 *                  stamped when the runner opens it), under the count of open sessions.
 *   - session-open — the "Open a session" dialog on the seeded `assistant` agent: its one
 *                  version and the version's "Keep running between turns".
 *   - session-detail — the page of a running session: its timeline, the card of the question its
 *                  background work asks, the composer, and the rail of its record, its usage and
 *                  its workspace (forced reads and a forced event stream).
 *   - session-expired — the page of an expired session: the line that says why it expired and
 *                  what is left of it, and its workspace, its files there to download (forced).
 *   - session-calls-not-stored — the page of a session whose turn holds a call whose arguments
 *                  its log did not keep and a platform call whose result it did not keep: each
 *                  card's "not stored" line (forced reads and a forced event stream).
 *   - doors      — the door registry (`GET /api/doors`) on the Doors page.
 *   - presets    — the Presets list (`GET /api/presets`): the two seeded
 *                  `studio_demo_echo` presets and the seeded saved model call, the master
 *                  pane rendered full-width (no selection). The version detail is NOT shot —
 *                  its version panel stamps a server `created_at` that would churn every run.
 *   - preset-kwargs-{fields,json} — the create-preset dialog's fixed-kwargs editor, in
 *                  its fields view and its raw JSON view.
 *   - preset-model-call — the create-preset dialog authoring a saved model call: the base tool
 *                  `model_call`, its instructions, tools and step bound as the fixed kwargs.
 *   - preset-maps — the create-preset dialog after authoring an input schema, an input
 *                  map and an output map.
 *   - preset-state-updates — the create-preset dialog's state binding: one template update on
 *                  the seeded `notes` state set to apply on the reply's delivery outcome (its
 *                  Applies field), its adapter mapping and op id, via a forced update template jq
 *                  on the `preferences` template in `GET /api/state-templates`.
 *   - states-{list,declaration,templates,records,consumers,record} — the platform state
 *                  store (`GET /api/states*`, `/api/state-templates`): the seeded `notes`
 *                  state's list row, its Declaration / Templates / Records / Consumers
 *                  tabs, and one subject's record page (document + `api:states` Writes audit).
 *   - state-template-typed — the state-template screen for the seeded `display` template: its
 *                  fields, Write policies, Parameters (name, schema, default) and the Trace writes line.
 *   - states-pending-saves — the States page's Pending saves card on its All outstanding tab:
 *                  a save awaiting its reply's outcome (Discard), the newer save held behind a
 *                  failed save (no action: it applies once that one is retried or discarded) and
 *                  the failed save (Retry / Discard), newest first, via a forced
 *                  `GET /api/state-pending-saves` payload (the demo backend runs nothing whose save
 *                  can fail or wait on a reply).
 *   - states-records-held — the Records tab with the line above the subjects table that counts
 *                  the subjects held by a pending save that has not applied and links to the
 *                  Pending saves card, via the live subjects page with a forced `held` entry (the
 *                  same failed save the pending-saves frame shows).
 *   - states-records-check — the Records tab's "Check records against the schema" card after a
 *                  live walk of the `notes` thread records: the summary and the misfits table, via
 *                  the live check page with a forced misfit added (every seeded record fits the
 *                  schema it was written under, so the demo backend reports none).
 *   - dashboard  —the observability Dashboard (`GET /api/observability/metrics`):
 *                  the seeded docs-demo monitoring backend gives it a real trend
 *                  chart AND a by-model breakdown.
 *   - dashboard-by-model-unavailable — the same Dashboard with the by-model card in
 *                  its degraded state, via a forced `byModelAvailable:false` payload
 *                  the live backend never returns.
 *   - runs       — the Dashboard's Runs tab over the runs index: the owner's own rows read
 *                  whole, each seeded one opening its trace, beside a member's runs of the
 *                  demo presets, read as facts only.
 *   - runs-error — the same Runs tab over a failed run (forced: every seeded run succeeds),
 *                  its Outcome cell's Error disclosure open on the failure's text.
 *   - trace-llm-parts — the newest seeded trace's model-call span: its input and output
 *                  messages in the parts view (the user prompt, the assistant text and the
 *                  "finish: stop" footer).
 *   - trace-references-recorded / -resolved — the newest seeded trace's `summarise` step,
 *                  whose input holds one reference to the model call's answer: the value
 *                  as recorded (the reference with its span id and pointer in the tree),
 *                  then resolved through the real resolved route.
 *   - trace-reference-missing — the same trace's `follow_up` step, whose reference names
 *                  a record the backend does not hold: the resolved route answers 502 and
 *                  the missing-value panel renders.
 *   - manifest   — the manifest document, its "MCP servers" block and its Extensions
 *                  section (non-empty `user_tools`, the loaded `ask_external`, the
 *                  manifest's extension settings).
 *   - manifest-managed-entries — the "MCP servers" block's Configuration card over three
 *                  connector-managed entries (`GET /api/manifest/preserved`, the installed
 *                  listing and the env refs, forced: the demo installs no connector): a
 *                  connector item's sub-service entry and an mcp-server item's entry that uses
 *                  a connector, each naming its install, the second with its env checklist,
 *                  and an entry whose item the listing does not hold.
 *   - served-endpoints — the Served endpoints registry: the sub-MCP list (empty, the
 *                  runner seeds none) above its inline create form.
 *   - storage    — the Storage browser over the seeded files, with the seeded
 *                  welcome-email.md open in the detail (deep-linked).
 *   - storage-delete-held — the Delete dialog of the seeded `jq/gate`, refused because
 *                  the seeded `gate-watch` hook's condition names it: the holder list.
 *   - system     — the health badge (the health router is loaded before the SPA
 *                  catch-all, so it renders ops text, not index.html) plus the
 *                  populated Plugin kinds table.
 *   - system-kinds — the same /system route scrolled to the "Plugin kinds" table,
 *                  populated from `GET /api/system/kinds`.
 *   - members    — the generic Members directory (`GET /api/auth/members` +
 *                  `GET /api/auth/member-actions`): the People table beside the Pending
 *                  invitations table, each row naming its provider in the Source
 *                  column and its actions joined from the declared catalog, populated
 *                  by the runner's member-action seed.
 *   - marketplace — the Marketplace list with the seeded generic plugin
 *                  (acme/alerts-relay) from the minimal seeded registry.
 *   - marketplace-install — the Marketplace detail page's route-mounting install
 *                  dialog for the seeded generic plugin (acme/alerts-relay): the
 *                  resolved routes, the per-item base-prefix remap input, and the
 *                  public-route acceptance checkbox, all from the minimal seeded
 *                  registry the runner boots (MARKETPLACE_URL).
 *   - connections — the Connections screen: the services (a connector of two ways, one
 *                  of one way, and an uninstalled listing that ships one, with Install
 *                  and connect), a private connection, a replaced one with its reason,
 *                  and a connection shared with the deployment.
 *   - connections-sharing — the same scene's Your connections section while a row's share
 *                  with everyone is in flight, its actions trigger reading "Sharing…".
 *   - connections-unsharing — the same scene's Shared connections section while its owner's
 *                  unshare is in flight, its actions trigger reading "Unsharing…".
 *   - conversations — the conversation monitor at its deepest level: a seeded route's
 *                  thread list beside one thread's transcript, both populated by the
 *                  real turns the runner drives through the authed api door.
 *   - conversation-inbound-attachments — a transcript whose visitor turn carries typed
 *                  inbound attachments (a served image inline, a document download chip),
 *                  via a forced transcript + served-media override the live backend never
 *                  produces.
 *   - conversation-inbound-reply-to — a transcript whose visitor turns quote earlier
 *                  messages: one quote the thread holds, drawn with its text, and one it
 *                  does not hold, drawn with the message id, via a forced transcript the
 *                  live backend never produces. Captured as the whole transcript card,
 *                  which runs past the viewport.
 *   - conversation-transcript-sends — a transcript carrying the platform's own sends: a send
 *                  made during a turn drawn inside that turn, a sent message and a question
 *                  asked outside any turn (the question sensitive, its reply not stored), a
 *                  platform notice, a failed channel notice and a send whose outcome is
 *                  unknown, both open delivery details showing, via forced transcript
 *                  records the demo backend never produces. Captured as the whole transcript
 *                  card, which runs past the viewport.
 *   - conversation-bulk-reset-{select,confirm,result} — the thread list's bulk reset over a
 *                  forced route and its three threads: every row ticked through the header
 *                  checkbox with the "Reset selected (3)" action, the confirm dialog naming the
 *                  count, and the per-item result (two threads reset, one failed row with its
 *                  reason and a Retry). The deletes are answered by route stubs, so no live
 *                  thread is forgotten.
 *   - entry-gate —the drill-in of the seeded `relay` web route: the web channel's
 *                  "Web chat" panel's entry-gate section, gate on, with its one `launch` code
 *                  row.
 *   - entry-gate-empty — the drill-in of the seeded `relay-open` web route: the panel's
 *                  "No entry codes" state.
 *   - entry-gate-mint — the panel's shown-once mint dialog on `relay-open`, after a real
 *                  mint (the fresh code and its chat link).
 *   - entry-gate-unavailable — the panel's "Entry gate unavailable" card, via the real
 *                  `GET /api/plugins` answer with the web channel's mounts emptied.
 *   - web-words — the same panel's words section on `relay`, with the route's own words
 *                  for its entry-refused page and its busy sentence stored through the
 *                  real words door.
 *   - conversation-route-tool-contract — the route CREATE dialog for the `studio_demo_echo`
 *                  tool on the `web` channel door, framing the execution key (the first
 *                  listed one) and the five door-contract jq fields.
 *   - conversation-route-reply-texts — the CREATE dialog for the `status-digest` agent
 *                  template (forced) framing its Reply texts group, with the failed-turn
 *                  and pairing-code words filled in.
 *   - conversation-route-channel-hint — the CREATE dialog's Door group on the `web`
 *                  channel, with that channel's identity hint under "Our identity".
 *   - conversation-route-no-grant — the CREATE dialog's Target group when `GET /api/agents`
 *                  answers 403 (forced): the Agent picker's refused note.
 *   - conversation-route-key-not-own — the EDIT dialog's Runs as field for a session
 *                  on a stub route bound to `svc-other`: the unlisted-key line and
 *                  the not-your-identity line (the live session answer with a fixed `user_id`).
 *   - conversation-route-own-identity — the CREATE dialog's Runs as field with the
 *                  session's own identity picked and an empty key list (forced): the own-
 *                  identity hint and the empty-list note.
 *   - conversation-route-session-target — the CREATE dialog's Target group on a Session
 *                  target, one open session picked from a stubbed session list (forced).
 *   - conversation-route-reply-legend — the CREATE dialog's Reply expression on a tool target
 *                  in the visual jq editor, its Legend open: what `.` and `$turn` hold.
 *   - conversation-config-refresh-failed — the per-target config CREATE dialog on a tool
 *                  target after a failed re-read of the tool descriptions and the states
 *                  catalog (forced 503s): the dialog's failed-refresh line with its Retry.
 *   - members-limits — a member's "Limits…" dialog over a stubbed person read: its seven
 *                  rows, each setting's default as its placeholder (forced).
 *   - members-team-things — a member's "Team things…" dialog over a stubbed view: one
 *                  private and one disabled thing with their states (forced).
 *   - schedule-contract — the add-schedule dialog framing its door-contract section (the
 *                  execution-key picker + the four jq fields), backed by the RQ scheduling
 *                  backend the docs-demo boot installs.
 *   - schedule-agent-target — the add-schedule dialog on an Agent target: the agent picked
 *                  from a forced agent list, its line, the Input with its line and the Start
 *                  expression in the place of the tool's fields (nothing is submitted).
 *   - scheduling-rows — the Scheduling page's schedules table with an interval row, a cron
 *                  row, a row carrying a backend error (its warning Error badge), and a row
 *                  each targeting an agent and one of the caller's sessions, via a forced
 *                  `GET /api/schedules` payload and session list (the demo backend records no
 *                  scheduling failure and seeds no schedule).
 *   - schedule-cron-error — the add-schedule dialog with a cron expression of the wrong
 *                  length, showing the field error (nothing is submitted).
 *   - hooks      — the Hooks registry with the seeded consumer hook (`notes-updater`).
 *   - interactions — the interactions inbox under the full key.
 *   - notifications — the notifications inbox under the full key (nondeterministic: each
 *                  row shows its server-stamped `created_at`).
 *   - hooks-trigger-link / -execution-key — the mint→QR dialog, and the register
 *                  form's execution-key picker.
 *   - hook-session-target — the register form's Target group on a Session target, one open
 *                  session picked from a stubbed session list (forced); nothing is submitted.
 *   - login      — the credential screen, captured signed out.
 *
 * SCOPED SET — authenticated as the seeded OWNED key (a capability-scoped session),
 * so the shell renders the projection-filtered view: a trimmed nav, list slices
 * limited to the projection, and inboxes limited to the key's own records.
 *   - scoped-tools         — `/tools` under the owned key: the trimmed nav plus the
 *                  catalog filtered to the projection's tools (one shot for both).
 *   - scoped-interactions  — `/interactions` under the owned key: only the pending
 *                  question it raised itself (it reads only the asks it raised).
 *   - scoped-notifications — `/notifications` under the owned key: only the
 *                  notification it recorded itself (it reads only its own records).
 *   - mint-claim-link      — the minted-key dialog's claim-link QR step (full key),
 *                  driven from the API-keys tab through the mint flow.
 *
 * There is deliberately NO `/login#claim=<token>` shot: the claim token is
 * single-use and burns on first load, so a mid-flight claim login is not
 * deterministically shootable — that leg is exercised by the Playwright e2e suite,
 * not here.
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

import { placeholderPng } from './placeholder-png.mjs';

const STUDIO_URL = process.env.STUDIO_URL ?? 'http://127.0.0.1:8765';
const OUT_DIR = process.env.OUT_DIR;
if (!OUT_DIR) {
  console.error('OUT_DIR is required: set it to the absolute directory the screenshots write to.');
  process.exit(1);
}
const VIEWPORT = { width: 1440, height: 900 };
const WAIT_TIMEOUT = 15000;

/** Framing for a `canvas` route (see `frameCanvasContent`): the margin left around
 * the graph, and the ceiling on a capture's dimensions — a graph larger than this is
 * shrunk to fit rather than producing an unbounded shot. */
const CANVAS_PADDING = 48;
const CANVAS_MAX_DIMENSION = 4096;

/** sessionStorage key the SDK `useAuth` reads (mirrors e2e/tests/helpers.ts). */
const SESSION_KEY = 'tai-studio.apiKey';
/** The full-admin skeleton key. Access control is ON in the boot, so the shell must
 * present a real key: the api-client sends this on every request, and the authed
 * feature routes both render and fetch real data with it. The runner
 * (docs-screenshots.sh) initializes the deployment through `POST /api/setup` and
 * exports the minted owner key as `STUDIO_API_KEY` — the single source of truth. The
 * literal fallback is for running this script standalone against a skeleton whose owner
 * key is that literal (i.e. `STUDIO_API_KEY=<this literal>`). */
const DEMO_KEY = process.env.STUDIO_API_KEY ?? 'sk-docs-demo-full-privilege-key';

/** The seeded SCOPED credential: an OWNED key (its `owner_user_id` is set), the
 * identity the capability-scoped shots authenticate as. Unlike `DEMO_KEY` it is a
 * raw key minted at runtime, so the runner (docs-screenshots.sh) mints it after
 * boot and exports it here — there is no static fallback. A scoped AUTHED_PAGES
 * entry carries it as `apiKey`; when any such entry is present this MUST be set,
 * else the entry would silently fall back to the full DEMO_KEY and mis-capture the
 * scoped view. The guard below turns that into a loud failure. */
const OWNED_KEY = process.env.STUDIO_OWNED_KEY;

/** The seeded conversation route and the thread inside it the Conversations shot
 * deep-links to. Both exist only at runtime — the route is created and its threads are
 * opened by real turns after boot — so the runner (docs-screenshots.sh) seeds them and
 * exports them here; there is no static fallback. Unset, the shot would deep-link a
 * route/thread that names nothing and capture an empty monitor, so it fails loudly. */
const CONVERSATION_ROUTE = process.env.STUDIO_CONVERSATION_ROUTE;
const CONVERSATION_THREAD = process.env.STUDIO_CONVERSATION_THREAD;

/** The two seeded web routes the entry-gate and words shots drill into, each texted at its own name
 * as its web identity: `ENTRY_GATE_ROUTE` gated with one live `launch` code,
 * `ENTRY_GATE_OPEN_ROUTE` ungated with none. The runner (docs-screenshots.sh) creates both
 * and seeds their gates after boot, then exports their names; there is no static fallback. */
const ENTRY_GATE_ROUTE = process.env.STUDIO_ENTRY_GATE_ROUTE;
const ENTRY_GATE_OPEN_ROUTE = process.env.STUDIO_ENTRY_GATE_OPEN_ROUTE;
/** The web channel's entry-gate doors, keyed by a web route's identity. */
const ENTRY_GATE_DOORS = '/api/channels/web/gates';
/** The panel the web channel's Studio plugin contributes to a web route's drill-in: its
 * entry-gate and words sections. */
const WEB_CHAT_PANEL = 'section[aria-label="Web chat"]';

/** When set (the automated CI pipeline sets it), skip the shots tagged
 * `nondeterministic` — the QR screens, whose QR encodes a freshly-minted random token
 * each run and would otherwise churn every automated regeneration. Unset for a manual
 * full run, which captures them too (for a QR-dialog UI change). */
const SKIP_NONDETERMINISTIC = process.env.SKIP_NONDETERMINISTIC_SHOTS === '1';

/** `ONLY=name1,name2` restricts the run to those frames (signed-in and public alike),
 * so a targeted change regenerates a handful of screens without capturing the whole set.
 * Unset captures every screen. An unknown name is a loud failure, never a silent no-op.
 * Documented in docs-screenshots.sh's header. */
const ONLY = process.env.ONLY
  ? new Set(
      process.env.ONLY.split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
    )
  : null;

/** The loud, shared error card. Its presence on any page means the capture is
 * broken; the script throws rather than shooting it. */
const ERROR_SELECTOR = '[role="alert"]:has-text("Something went wrong")';

/** Take the FIRST listed execution key inside `scope`. */
async function pickFirstExecutionKey(page, scope) {
  await scope.getByRole('combobox', { name: 'Runs as' }).click();
  await page.getByRole('option').first().click();
}

/** The fixed identity the session frames name in place of the minted key's own `user_id`. */
const FRAMED_SESSION_USER = 'studio-docs-admin';

/** The fixed owner the session frames lay over the minted key's own: the principal the
 * framed session acts as, so a stub record it owns names this owner. */
const FRAMED_SESSION_OWNER = 'docs-owner';
const FRAMED_SESSION_FIELDS = {
  user_id: FRAMED_SESSION_USER,
  owner_user_id: FRAMED_SESSION_OWNER,
  principal: { user_id: FRAMED_SESSION_OWNER, display_name: FRAMED_SESSION_OWNER, kind: 'human' },
};

/**
 * Serve `GET /api/auth/me` as the live projection with `fields` laid over it, so a frame
 * draws a fixed session identity whatever the capture key resolves to. A live answer that
 * is not a projection fails the capture loudly.
 */
async function stubSessionFields(page, fields) {
  await page.route(
    (url) => url.pathname === '/api/auth/me',
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      if (!response.ok()) {
        throw new Error(`GET /api/auth/me answered ${String(response.status())}`);
      }
      const body = await response.json();
      if (typeof body.data?.user_id !== 'string') {
        throw new Error(`GET /api/auth/me carried no projection: ${JSON.stringify(body)}`);
      }
      await route.fulfill({ response, json: { ...body, data: { ...body.data, ...fields } } });
    },
  );
}

/** A route dialog field's whole block (label, description, control and lines): a single
 * field's label is a `label`, a group's a `span`. */
function routeDialogField(page, label, { group = false } = {}) {
  return page
    .getByRole('dialog')
    .locator(`.tai-field:has(> ${group ? 'span' : 'label'}:text-is("${label}"))`);
}

/**
 * Bring the dialog content from `first`'s top to `last`'s bottom whole inside the dialog's
 * scrolling body, below its header: the viewport grows by what the content lacks, then
 * `first` is scrolled to the body's top. An element shot of content taller than the body
 * would take in the header drawn over it.
 */
async function fitInDialogBody(page, first, last) {
  const top = await first.evaluate((el) => el.getBoundingClientRect().top);
  const bottom = await last.evaluate((el) => el.getBoundingClientRect().bottom);
  const scroller = await first.evaluate((el) => {
    let node = el.parentElement;
    while (node && node.scrollHeight <= node.clientHeight) node = node.parentElement;
    if (!node) throw new Error('the dialog has no scrolling body');
    return node.getBoundingClientRect().height;
  });
  const grow = Math.max(0, Math.ceil(bottom - top - scroller) + 48);
  if (grow > 0) {
    await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height + grow });
    await page.waitForTimeout(200);
  }
  await first.evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
}

/** Open the route CREATE dialog and pick the target kind (`Agent`, `Tool` or `Session`). */
async function openRouteDialog(page, targetKind) {
  await page.getByRole('button', { name: 'Create route' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Route name' }).fill('events');
  await pickRouteOption(page, dialog, 'Target kind', targetKind);
  return dialog;
}

/** Pick `option` in the route dialog's combobox named `name`. */
async function pickRouteOption(page, dialog, name, option) {
  await dialog.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Fill the channel door on the demo's `web` channel. */
async function fillWebDoor(page, dialog) {
  await pickRouteOption(page, dialog, 'Door', 'Channel');
  await pickRouteOption(page, dialog, 'Channel', 'web');
  await dialog.getByRole('textbox', { name: 'Our identity' }).fill('events');
}

/**
 * Open the create-preset dialog and author three fixed kwargs on the fields editor: a
 * text row, a number row, and a secret-reference row picking a seeded env key. Returns
 * the dialog locator. Shared by both preset-kwargs frames (fields + JSON view).
 *
 * The base tool is `studio_demo_form`, whose params (name/count/mood) are the row keys —
 * a preset's kwargs must name real base-tool params. The secret-reference row picks
 * `SERVICE_API_TOKEN`, the env key the runner seeds before any run is parked.
 */
async function authorPresetKwargs(page) {
  await page.getByRole('button', { name: 'Create preset' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('daily_digest');
  await dialog.getByRole('textbox', { name: /Description/ }).fill('Posts the daily digest.');
  await dialog.getByRole('combobox', { name: /Base tool/ }).click();
  await page.getByRole('option', { name: 'studio_demo_form' }).first().click();

  // A text row.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('name');
  await dialog.getByLabel('Value', { exact: true }).last().fill('Ada');

  // A number row.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('count');
  await dialog.getByRole('combobox', { name: 'Type' }).last().click();
  await page.getByRole('option', { name: 'Number' }).click();
  await dialog.getByLabel('Value', { exact: true }).last().fill('3');

  // A secret-reference row picking the seeded env key.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('mood');
  await dialog.getByRole('combobox', { name: 'Type' }).last().click();
  await page.getByRole('option', { name: 'Secret reference' }).click();
  await dialog.getByRole('combobox', { name: 'Secret reference' }).click();
  await page.getByRole('option', { name: 'SERVICE_API_TOKEN' }).click();
  // The committed key renders as a chip ("Change reference" replaces the picker).
  await dialog.getByRole('button', { name: 'Change reference' }).waitFor({ state: 'visible' });
  return dialog;
}

/**
 * Scroll the fixed-kwargs field to the top of the dialog so the shot frames the whole
 * editor — the "Fixed kwargs" label first, then the description, the Fields/JSON switch
 * and the rows — rather than the base-picker above it, regardless of the boot.
 */
async function frameKwargsEditor(page) {
  await page
    .getByRole('dialog')
    .getByText('Fixed kwargs', { exact: true })
    .first()
    .evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
    });
}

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

/** Delete the record at the `door` path through the real door. */
async function deleteRecord(page, door) {
  const deleted = await page.request.delete(`${STUDIO_URL}${door}`, {
    headers: { 'x-api-key': DEMO_KEY },
  });
  if (!deleted.ok()) throw new Error(`deleting ${door} failed (${deleted.status()})`);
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

/** The API key the `mint-claim-link` frame creates and its teardown deletes. */
const CLAIM_LINK_KEY_ID = 'svc-demo';
/** The trigger link the `hooks-trigger-link` frame creates and its teardown deletes. */
const TRIGGER_LINK_NAME = 'events-link';

/**
 * Pages captured while SIGNED IN. `wait` is a selector proving the screen rendered
 * its POPULATED content (a real row/card, not a spinner or empty state) before the
 * shot. `action`, when present, drives the page into its captured state. `setup`,
 * when present, runs before navigation (e.g. to register a route override that
 * forces a payload the live backend does not produce). `teardown`, when present, runs
 * after the shot and undoes what the frame wrote through the real doors. `canvas`,
 * when true, marks a route whose main surface is a React Flow pane: the shot frames
 * the whole graph first (see `frameCanvasContent`) so a tall canvas is captured
 * complete rather than clipped at the pane's fitView min-zoom.
 */
// A forced dashboard-metrics payload for the by-model UNAVAILABLE state: the live
// demo backend returns real model activity, so `byModelAvailable` is never `false`
// there. Full shape (decoded by the hand-written `dashboardMetrics` schema) with an
// empty breakdown flagged unavailable; the summary and trend series stay truthful.
const BY_MODEL_UNAVAILABLE_METRICS = {
  summary: {
    totalRuns: 2,
    totalCost: 0.0123,
    totalTokens: 512,
    averageLatencyMs: 240,
    avgCostPerRun: 0.006,
    avgTokensPerRun: 256,
    timeToFirstTokenMs: null,
  },
  timeSeries: [
    {
      bucket: '2026-08-01T00:00:00.000Z',
      runs: 2,
      cost: 0.0123,
      avgLatencyMs: 240,
      totalTokens: 512,
    },
  ],
  byModel: [],
  byModelAvailable: false,
  granularity: 'day',
};

/** The failed run of the `runs-error` frame, beside a run that succeeded (forced). */
const FAILED_RUN_ID = 'run-docs-failed';
const RUNS_WITH_ERROR = {
  items: [
    {
      runId: FAILED_RUN_ID,
      traceId: null,
      kind: 'model-call',
      door: 'api:tools',
      tool: 'model_call',
      preset: 'status_summary',
      version: 1,
      outcome: 'error',
      error:
        'The model provider refused the call: the image at https://example.com/status-chart.png could not be read (HTTP 404).',
      principal: FRAMED_SESSION_OWNER,
      key: null,
      session: null,
      turn: null,
      startedAt: '2026-12-03T14:20:00Z',
      endedAt: '2026-12-03T14:20:03Z',
      costUsd: 0.0031,
      inputTokens: 412,
      outputTokens: 0,
      interactionId: null,
      resumedInteractions: null,
      attempts: null,
      calls: null,
      connections: null,
    },
    {
      runId: 'run-docs-done',
      traceId: null,
      kind: 'model-call',
      door: 'api:tools',
      tool: 'model_call',
      preset: 'status_summary',
      version: 1,
      outcome: 'success',
      error: null,
      principal: FRAMED_SESSION_OWNER,
      key: null,
      session: null,
      turn: null,
      startedAt: '2026-12-03T14:05:00Z',
      endedAt: '2026-12-03T14:05:04Z',
      costUsd: 0.0089,
      inputTokens: 1204,
      outputTokens: 96,
      interactionId: null,
      resumedInteractions: null,
      attempts: null,
      calls: null,
      connections: null,
    },
  ],
  next_cursor: null,
};

// The newest seeded docs-demo trace: its model call records its prompt and answer in the
// GenAI parts shape, its `summarise` step references that answer, and its `follow_up` step
// references a record no trace holds.
const SEEDED_TRACE_ID = 'docs-demo-024';
const SEEDED_TRACE_PATH = `/observability?tab=runs&trace=${SEEDED_TRACE_ID}`;
const seededSpanRow = (suffix) =>
  `[data-testid="waterfall-row"][data-span-id="${SEEDED_TRACE_ID}-${suffix}"]`;
// The newest seeded trace's prompt, the model call's input message.
const SEEDED_PROMPT = 'Summarise the incident timeline for the service outage.';
// The pointer of the `summarise` step's reference into the model call's answer.
const SEEDED_REFERENCE_POINTER = '/0/parts/0/content';

/** Select the seeded trace's span `suffix` and wait until its detail pane shows every one of `texts`. */
async function openSeededSpan(page, suffix, ...texts) {
  await page.locator(seededSpanRow(suffix)).click();
  for (const text of texts) {
    await page
      .getByTestId('span-detail')
      .getByText(text)
      .first()
      .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  }
}

/** Choose the span detail's "Resolved" view and wait until it shows `text`. */
async function showResolved(page, text) {
  const detail = page.getByTestId('span-detail');
  await detail.getByRole('radio', { name: 'Resolved' }).click();
  await detail.getByText(text).first().waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

// The pending-saves payload is FORCED through a route override: a save fails only when its
// apply is refused after the run committed (a re-declare between the two, or a deferred call
// that fails), and the demo backend runs nothing that defers a call or stages across a
// re-declare. Two saves on one `notes` subject: the older one failed its records phase, the
// newer one waits behind it; a third, newest save on another subject waits for its turn's reply
// to land (a reply the demo backend never sends). Each answer is the door's real page shape
// (decoded by the studio's strict `pendingSavesPage` schema), answered per `status` filter the
// way the door filters: `failed`, `awaiting_outcome` and `parked` list the saves in that status,
// `outstanding` (or none) all three. The ages are relative to the capture, so the Age column
// reads the same on every run.
const PENDING_SAVES_SUBJECT = {
  target_kind: 'tool',
  target_name: 'studio_demo_echo',
  kind: 'thread',
  key: 't-002',
};
function pendingSavesPage(status) {
  const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const failed = {
    id: '41',
    status: 'failed',
    run_id: 'Zq3vK8mP2xL9wT4nR7bY1c',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: PENDING_SAVES_SUBJECT }],
    calls: [{ kind: 'tool', target: 'studio_demo_echo' }],
    attempts: 1,
    last_error:
      "ValueValidationError: state 'notes' subject tool/studio_demo_echo/thread/t-002: record invalid under the state schema at $.items[0].id: 7 is not of type 'string'",
    failed_phase: 'records',
    landed_status: null,
    created_at: ago(12),
    failed_at: ago(12),
  };
  const held = {
    id: '42',
    status: 'pending',
    run_id: 'Hf6tN2qW8eR4yU1iO9pA3s',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: PENDING_SAVES_SUBJECT }],
    calls: [],
    attempts: 0,
    last_error: null,
    failed_phase: null,
    landed_status: null,
    created_at: ago(4),
    failed_at: null,
  };
  const awaiting = {
    id: '43',
    status: 'awaiting_outcome',
    run_id: '5e1f7a2b-9c3d-4f8e-a6b0-2d4c6e8f0a13',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: { ...PENDING_SAVES_SUBJECT, key: 't-001' } }],
    calls: [],
    attempts: 0,
    last_error: null,
    failed_phase: null,
    landed_status: null,
    created_at: ago(1),
    failed_at: null,
  };
  const all = [awaiting, held, failed];
  const items =
    status === null || status === 'outstanding' ? all : all.filter((s) => s.status === status);
  return { items, next_cursor: null, outstanding: 3, failed: 1, awaiting_outcome: 1, parked: 0 };
}

// The demo's attached `preferences` template declares no update program, so the template catalog
// is fetched live and answered with one added to it: `set_locale`, which writes the template's
// `locale` from its `locale` input once the reply is delivered. The binding editor offers it as
// an update source; it may apply on the reply's delivery outcome because it declares the
// `status` input the platform sets then.
const PREFERENCES_UPDATE_JQ = {
  set_locale: {
    purpose: 'update',
    description: 'set the display locale',
    params: ['locale', 'status'],
    reads: [],
    writes: [['locale']],
    jq: {
      content:
        'if $input.status == "delivered" then [{op: "set", path: ["locale"], value: $input.locale}] else [] end',
    },
  },
};

// The Records tab's held line reads the `held` entries the subjects page carries. The live
// page is fetched and answered with the two saves of the pending-saves payload above added:
// the failed save (held by itself) and the outstanding save held behind it, both on the
// listed subject `t-002`.
const HELD_ON_SUBJECTS_PAGE = [
  { save_id: '41', held_by: '41', subjects: [PENDING_SAVES_SUBJECT] },
  { save_id: '42', held_by: '41', subjects: [PENDING_SAVES_SUBJECT] },
];

// The Check records card lists only the records that do not fit the state's current schema.
// Every seeded `notes` record was validated against that schema when it was written, so the
// live walk finds none; the walk's first page is fetched live and answered with one misfit
// added on the listed subject `t-001` (a stored item id that is not a string, the reason the
// pending-saves payload above names). Its `updated_at` is a fixed instant, so the Updated cell
// reads the same on every run.
const CHECK_RECORDS_MISFIT = {
  subject: { target_kind: 'tool', target_name: 'studio_demo_echo', kind: 'thread', key: 't-001' },
  updated_at: 1_788_255_000,
  reasons: [{ path: '$.items[0].id', message: "7 is not of type 'string'" }],
};
/** The Records tab's Check records card. */
const checkRecordsCard = (page) =>
  page.locator('.tai-card').filter({
    has: page.getByRole('heading', { name: 'Check records against the schema', level: 3 }),
  });

// The Members People table's "Mixed roles" badge reads a person whose logins hold different
// roles. The demo's accounts provider holds one login per person, so the live directory is
// fetched and answered with one forced member row added: two logins, one `viewer` and one
// `admin`, so the row carries no single role. It reuses a live member row's action keys, so its
// actions render as every other row's do.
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

/** One open session of the caller's, the Session target frames' only option (forced). */
const DOCS_SESSION = {
  id: 'ses-docs',
  agent: 'assistant',
  agent_version: 2,
  built_version: 2,
  kind: 'assistant',
  state: 'idle',
  owner: FRAMED_SESSION_OWNER,
  key: null,
  holder: null,
  opened_at: '2026-12-01T09:00:00Z',
  expires_at: '2999-01-01T00:00:00Z',
  expiry_cause: 'lifetime',
  closed_at: null,
  removal_at: null,
  kind_state_until: null,
  lease_until: null,
  last_turn_at: null,
  last_work_at: null,
  last_files_at: null,
  open_work: {},
  compute: 'asleep',
  network: 'none',
  disk_class: null,
  idle_shutdown_seconds: 900,
  keep_running: false,
  sandbox_session_id: null,
  started_builds: [],
  forked_from: null,
  origin: null,
};

/** The sessions the `sessions` frame lists, newest first, with fixed times (forced). */
const LISTED_SESSIONS = [
  {
    ...DOCS_SESSION,
    id: 'ses-relay',
    state: 'running',
    compute: 'running',
    opened_at: '2026-12-03T14:05:00Z',
    last_turn_at: '2026-12-03T14:20:00Z',
    origin: { key: '+15550000001', record: { kind: 'route', name: 'chat-line' } },
  },
  {
    ...DOCS_SESSION,
    id: 'ses-digest',
    state: 'waiting',
    opened_at: '2026-12-02T07:00:00Z',
    last_turn_at: '2026-12-03T07:00:00Z',
    origin: { key: 'nightly-digest', record: { kind: 'schedule', name: 'nightly-digest' } },
  },
  {
    ...DOCS_SESSION,
    id: 'ses-review',
    opened_at: '2026-12-01T09:00:00Z',
    last_turn_at: '2026-12-01T09:30:00Z',
    forked_from: { session: 'ses-notes', turn: 3 },
  },
];

/** The running session of the `session-detail` frame: its second turn runs beside a work of its first. */
const RUNNING_SESSION = {
  ...LISTED_SESSIONS[0],
  kind: 'echo',
  expires_at: '2026-12-04T14:05:00Z',
  network: 'egress',
  open_work: { 'work-1': 1 },
};

/** The question that session's background work waits on, as the caller's inbox holds it. */
const SESSION_QUESTION = {
  interaction_id: 'ask-1',
  group_id: 'group-1',
  answer_format: 'confirm',
  question: 'relay-2 has not recovered. Restart it now?',
  format_payload: {},
  created_at: '2026-12-03T14:21:00Z',
  timeout_at: '2026-12-03T15:21:00Z',
  sensitive: false,
};

/** A message of the line the session was opened by, as the first event of its turn's log. */
const lineMessage = (inputId, text) => ({
  event: 'input.received',
  data: { input_id: inputId, text, attachments: [], door: 'channel:web' },
});

/** The session's record as its log opens with it: without its compute. */
const openedEvent = (session) => ({
  event: 'session.opened',
  data: { ...session, compute: undefined },
});

/** One whole turn over the alerts, up to its end. */
const ALERTS_TURN = [
  lineMessage('in-1', 'Which relays raised an alert today?'),
  { event: 'turn.started', turn: 1, data: { input_id: 'in-1' } },
  {
    event: 'tool.call',
    turn: 1,
    data: { call_id: 'call-1', name: 'read_alerts', arguments: { since: 'today' } },
  },
  {
    event: 'tool.result',
    turn: 1,
    data: { call_id: 'call-1', name: 'read_alerts', ok: true, result: 'relay-1, relay-2' },
  },
  { event: 'background.started', turn: 1, data: { work_id: 'work-1', label: 'Watch relay-2' } },
  {
    event: 'message.final',
    turn: 1,
    data: {
      text: 'Two relays today:\n\n- **relay-1** recovered by itself\n- **relay-2** is still down; I keep watching it',
    },
  },
  {
    event: 'usage',
    turn: 1,
    data: { input_tokens: 1840, output_tokens: 126, cost_usd: 0.0142 },
  },
  { event: 'turn.ended', turn: 1, data: { stopped: false, duration_ms: 4200 } },
];

const RUNNING_SESSION_EVENTS = [
  openedEvent(RUNNING_SESSION),
  ...ALERTS_TURN,
  lineMessage('in-2', 'Write a short note on relay-1 for the team.'),
  { event: 'turn.started', turn: 2, data: { input_id: 'in-2' } },
  {
    event: 'ask',
    turn: 1,
    work_id: 'work-1',
    data: {
      ask_id: SESSION_QUESTION.interaction_id,
      question: SESSION_QUESTION.question,
      answer_format: SESSION_QUESTION.answer_format,
      expiry_at: SESSION_QUESTION.timeout_at,
    },
  },
];

/** The expired session of the `session-expired` frame; its sandbox is up for its files. */
const EXPIRED_SESSION = {
  ...DOCS_SESSION,
  id: 'ses-alerts',
  kind: 'echo',
  state: 'expired',
  compute: 'running',
  network: 'egress',
  expires_at: '2026-12-02T09:00:00Z',
  removal_at: '2027-01-01T09:00:00Z',
  last_turn_at: '2026-12-01T09:30:00Z',
};

const EXPIRED_SESSION_EVENTS = [
  openedEvent(EXPIRED_SESSION),
  ...ALERTS_TURN,
  {
    event: 'background.finished',
    turn: 1,
    work_id: 'work-1',
    data: { work_id: 'work-1', ok: true, result: 'relay-2 recovered at 09:28' },
  },
  {
    event: 'session.expired',
    data: { expires_at: EXPIRED_SESSION.expires_at, cause: EXPIRED_SESSION.expiry_cause },
  },
];

/** The session of the `session-calls-not-stored` frame: its one turn has ended. */
const CALLS_SESSION = {
  ...RUNNING_SESSION,
  id: 'ses-relay-calls',
  state: 'idle',
  open_work: {},
};

/** One turn whose log kept neither a call's arguments nor a platform call's result. */
const CALLS_SESSION_EVENTS = [
  openedEvent(CALLS_SESSION),
  lineMessage('in-1', 'Post the relay-1 note to the team.'),
  { event: 'turn.started', turn: 1, data: { input_id: 'in-1' } },
  { event: 'tool.call', turn: 1, data: { call_id: 'call-1', name: 'read_alerts' } },
  {
    event: 'tool.result',
    turn: 1,
    data: {
      call_id: 'call-1',
      name: 'read_alerts',
      ok: true,
      result: 'relay-1 recovered at 09:12',
    },
  },
  {
    event: 'bridge.call',
    turn: 1,
    data: {
      call_id: 'call-2',
      name: 'studio_demo_echo',
      arguments: { message: 'relay-1 recovered at 09:12 and is healthy.' },
    },
  },
  {
    event: 'bridge.result',
    turn: 1,
    data: { call_id: 'call-2', name: 'studio_demo_echo', ok: true, cost_usd: 0.0021 },
  },
  { event: 'message.final', turn: 1, data: { text: 'Posted the relay-1 note to the team.' } },
  {
    event: 'usage',
    turn: 1,
    data: { input_tokens: 1280, output_tokens: 88, cost_usd: 0.0104 },
  },
  { event: 'turn.ended', turn: 1, data: { stopped: false, duration_ms: 3100 } },
];

/** The root of the sessions' workspaces. */
const SESSION_FILES = [
  { name: 'notes', kind: 'dir', bytes: 0, modified_at: '2026-12-01T09:20:00Z' },
  { name: 'alerts.csv', kind: 'file', bytes: 18432, modified_at: '2026-12-01T09:25:00Z' },
  { name: 'summary.md', kind: 'file', bytes: 1536, modified_at: '2026-12-01T09:30:00Z' },
];

/** The picker row `DOCS_SESSION` reads as, in the browser's own date format. */
const DOCS_SESSION_OPTION = /^assistant v2 · idle · opened /;

// The forced schedules listing the `scheduling-rows` frame renders: one interval, one cron, one
// row carrying a backend scheduling failure, and one each targeting an agent and the caller's
// session (`DOCS_SESSION`), as typed `ScheduleListRow` rows with fixed values, each a private
// schedule of the framed session's owner.
const SCHEDULE_ROW_OWNERSHIP = {
  owner: FRAMED_SESSION_OWNER,
  visibility: 'private',
  shared_with: null,
  paused: false,
};
const SCHEDULE_ROWS = [
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'hourly-sync',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: { kind: 'interval', every: 3600, relative: false },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'nightly-refresh',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: {
      kind: 'crontab',
      minute: '0',
      hour: '2',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '*',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'weekly-digest',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: {
      kind: 'crontab',
      minute: '30',
      hour: '6',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '1',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: {
      message: 'the worker could not re-arm the schedule',
      at_iso: '2026-01-05T06:30:00+00:00',
    },
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'morning-brief',
    target_kind: 'agent',
    target_name: 'status-digest',
    cadence: {
      kind: 'crontab',
      minute: '0',
      hour: '8',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '*',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'standup-ping',
    target_kind: 'session',
    target_name: DOCS_SESSION.id,
    cadence: { kind: 'interval', every: 86400, relative: false },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
];

// The inbound-attachments transcript is FORCED through a route override: the live demo
// backend mints no byte-backed inbound attachments, so the transcript record, its thread
// and its served-media bitmap are all stubbed to render the attachment states
// deterministically. The record is stamped `ATTACHMENT_MINUTES_AGO` before the capture, so
// its relative time label reads the same on every run.
const ATTACHMENT_TRANSCRIPT_ROUTE = 'assistant-line';
const ATTACHMENT_TRANSCRIPT_THREAD = 'assistant-line-demo';
const ATTACHMENT_TRANSCRIPT_ADDRESS = '+10000000000';
const ATTACHMENT_IMAGE_URL = `/api/interactions/media/${'b'.repeat(43)}`;
const ATTACHMENT_DOCUMENT_URL = `/api/interactions/media/${'c'.repeat(43)}`;
const ATTACHMENT_PNG = placeholderPng(240, 150);
const ATTACHMENT_TRANSCRIPT_RECORD = {
  message_id: 'm-201',
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
  client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
  caller_principal: null,
  origin: 'client',
  inbound_text: 'here are the files you asked for',
  inbound_attachments: [
    { kind: 'image', url: ATTACHMENT_IMAGE_URL, caption: 'the layout' },
    { kind: 'document', url: ATTACHMENT_DOCUMENT_URL, filename: 'report.pdf' },
  ],
  answer_status: 'answered',
  answer: 'Thanks — received.',
  successor_id: null,
  delivery_status: 'delivered',
};
const ATTACHMENT_MINUTES_AGO = 8;

// The sends transcript is FORCED on the same stubbed thread: the demo backend runs no channel
// that records platform sends, so the turn, the send made during it, the sends made outside any
// turn and their outcomes are stubbed records, oldest first. Each label the frame draws follows
// from its record: only `m-302` carries a `turn_message_id`, so it alone is drawn inside a turn.
// Each record is stamped `minutesAgo` before the capture (like the bulk-reset threads), so the
// transcript's relative time labels read the same on every run.
const SENDS_RECORD_BASE = {
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
  client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
  caller_principal: null,
  inbound_attachments: null,
};
const SEND_RECORD_BASE = {
  ...SENDS_RECORD_BASE,
  origin: 'send',
  inbound_text: '',
  answer_status: null,
  successor_id: null,
  turn_message_id: null,
};
const SENDS_TRANSCRIPT_RECORDS = [
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-301',
    origin: 'client',
    inbound_text: 'is the nightly export done',
    answer_status: 'answered',
    answer: 'Yes — the export finished at 02:10.',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 50,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-302',
    sent_by: 'notify',
    turn_message_id: 'm-301',
    answer: 'Checking the export log now.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 28, provider_message_ids: ['SM-302'] }],
    minutesAgo: 49,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-303',
    sent_by: 'notify',
    answer: 'Your weekly summary is ready.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 29, provider_message_ids: ['SM-303'] }],
    minutesAgo: 40,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-304',
    sent_by: 'ask',
    answer: 'Please reply with the one-time code from your account page.',
    ask: { answer_format: 'text', attempts: 1, interaction_id: 'int-304', sensitive: true },
    ask_reply: {
      answer: null,
      answeredMinutesAgo: 29,
      medium_message_id: 'SM-in-304',
    },
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 59, provider_message_ids: ['SM-304'] }],
    minutesAgo: 30,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-305',
    sent_by: 'notice',
    answer: 'This conversation was linked to your other channel.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 51, provider_message_ids: ['SM-305'] }],
    minutesAgo: 20,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-306',
    sent_by: 'channel',
    answer: 'That form has closed.',
    delivery_status: 'failed',
    attempts: 1,
    error: 'ChannelDeliveryError: the provider refused the recipient',
    minutesAgo: 10,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-307',
    sent_by: 'notify',
    answer: 'Your export link expires tomorrow.',
    delivery_status: 'outcome_unknown',
    attempts: 1,
    error: 'the send did not answer within 30s; the outcome is unknown',
    minutesAgo: 5,
  },
];

/** The sends transcript stamped against `nowSeconds`, oldest first. */
// The reply-to transcript is FORCED on the same stubbed thread, oldest first: an answered turn,
// a turn quoting that answer (held, so its text shows) and a turn quoting a message the thread
// does not hold. Each record is stamped `minutesAgo` before the capture.
const REPLY_TO_ANSWER = 'There are two options: the daily digest or the weekly summary.';
const REPLY_TO_TRANSCRIPT_RECORDS = [
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-401',
    origin: 'client',
    inbound_text: 'which reports can I get',
    answer_status: 'answered',
    answer: REPLY_TO_ANSWER,
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 30,
  },
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-402',
    origin: 'client',
    inbound_text: 'the second one, please',
    inbound_reply_to: { message_id: 'wamid.demo-401', status: 'found', text: REPLY_TO_ANSWER },
    answer_status: 'answered',
    answer: 'Done: the weekly summary is on.',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 20,
  },
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-403',
    origin: 'client',
    inbound_text: 'and is this one still right?',
    inbound_reply_to: { message_id: 'wamid.demo-117', status: 'not_found', text: null },
    answer_status: 'answered',
    answer: 'I cannot see that earlier message here. Could you send it again?',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 10,
  },
];

function sendsTranscriptRecords(nowSeconds) {
  return SENDS_TRANSCRIPT_RECORDS.map(({ minutesAgo, ...record }) => {
    const at = nowSeconds - minutesAgo * 60;
    const stamped = { ...record, created_at: at, updated_at: at };
    if (record.ask_reply) {
      const { answeredMinutesAgo, ...reply } = record.ask_reply;
      const answeredAt = new Date((nowSeconds - answeredMinutesAgo * 60) * 1000);
      stamped.ask_reply = { ...reply, answered_at: answeredAt.toISOString() };
    }
    return stamped;
  });
}

/** Open the delivery detail of the transcript exchange whose text includes `text`. */
async function openDeliveryDetail(page, text) {
  await page
    .getByTestId('conversation-exchange')
    .filter({ hasText: text })
    .getByTestId('exchange-owner-detail')
    .locator('summary')
    .click();
}

/** One paged read-door envelope shaped as the doors return it. */
function pageOf(items, extra = {}) {
  return {
    items,
    total: items.length,
    page_size: 100,
    next_cursor: null,
    truncated: false,
    ...extra,
  };
}

/** Answer every `GET` on `pathname` with the skeleton's `{ data }` envelope; other methods
 * fall through to the live skeleton. */
async function stubGet(page, pathname, data) {
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data } });
    },
  );
}

/**
 * Answer every read of the event stream at `pathname` with the log of `events`, left open after
 * them as a live stream is. A routed answer is whole, so its stream would end and the page would
 * say it reconnects: the page's own `fetch` is what answers here.
 */
async function stubEventStream(page, pathname, events) {
  const body = events
    .map(
      (event, index) =>
        `event: ${event.event}\nid: ${index + 1}\ndata: ${JSON.stringify({ seq: index + 1, ...event })}\n\n`,
    )
    .join('');
  await page.addInitScript(
    ([streamed, log]) => {
      const { fetch } = globalThis;
      globalThis.fetch = (input, init) => {
        const url = input instanceof globalThis.Request ? input.url : input;
        if (new URL(url, globalThis.location.href).pathname !== streamed) return fetch(input, init);
        const open = new globalThis.ReadableStream({
          start: (stream) => stream.enqueue(new globalThis.TextEncoder().encode(log)),
        });
        return Promise.resolve(
          new globalThis.Response(open, { headers: { 'content-type': 'text/event-stream' } }),
        );
      };
    },
    [pathname, body],
  );
}

/**
 * Serve every read the page of `session` makes: its record and usage, the stream of `events`, its
 * workspace's root, the caller's pending `questions`, and what words its kind, its network and its
 * agent's versions.
 */
async function stubSessionPage(page, session, events, questions = []) {
  const path = `/api/sessions/${session.id}`;
  await stubGet(page, path, {
    ...session,
    usage: { turns: 2, input_tokens: 3120, output_tokens: 214, cost_usd: 0.0246 },
  });
  await stubEventStream(
    page,
    `${path}/events`,
    events.map((event) => ({
      session_id: session.id,
      turn: 0,
      at: session.last_turn_at,
      ...event,
    })),
  );
  await stubGet(page, `${path}/files/`, { path: '', entries: SESSION_FILES });
  await stubGet(page, '/api/interactions', pageOf(questions, { page_size: 200 }));
  await stubAgentKinds(page);
  await stubGet(page, '/api/connections', { items: [], total: 0, unhealthy: 0 });
  await stubGet(page, '/api/sandbox', {
    present: true,
    provider: 'local',
    module: null,
    sessions: 1,
    policy: {
      egress: 'egress',
      isolation: 'container',
      scrub_transcript: true,
      durable: false,
    },
    tiers_enforced: ['none', 'internal', 'egress'],
    egress_allow_list: true,
    prepared_environments: 0,
  });
  await stubGet(
    page,
    `/api/agents/${session.agent}/versions`,
    [1, 2].map((version) => ({
      version,
      body: { kind: 'echo', instructions: 'Answer in one line.' },
      created_at: '2026-11-30T09:00:00Z',
      is_current: version === 2,
      tags: [],
    })),
  );
}

/** Wait until the stream of `session`'s page is live and its files are listed, then frame it whole. */
async function settleSessionPage(page, session) {
  await page
    .getByRole('heading', { level: 1, name: `${session.agent} v${session.agent_version}` })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page
    .getByText('Live', { exact: true })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page
    .getByText('summary.md', { exact: true })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await fitPage(page);
}

/**
 * Fit the viewport to the page's whole content: measured under a viewport too tall for anything
 * to scroll, since a session's timeline takes its height from the viewport's.
 */
async function fitPage(page) {
  await page.setViewportSize({ width: VIEWPORT.width, height: CANVAS_MAX_DIMENSION });
  const height = await page
    .locator('#main-content > .tai-page')
    .evaluate((el) => Math.ceil(el.getBoundingClientRect().height));
  await page.setViewportSize({
    width: VIEWPORT.width,
    height: Math.max(VIEWPORT.height, height),
  });
}

/**
 * Answer every later `GET` on `pathnames` with a 503 carrying `message`, then re-read every
 * stale read on the page as its return to the foreground does: a read already on screen
 * keeps its data and its re-read fails.
 */
async function failRereads(page, pathnames, message) {
  await page.route(
    (url) => pathnames.includes(url.pathname),
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ status: 503, json: { error: message } });
    },
  );
  await page.evaluate(() => {
    globalThis.dispatchEvent(new globalThis.Event('visibilitychange'));
  });
}

/** Leave every `POST` on `pathname` unanswered until the page closes, so the write it
 * carries stays in flight for the capture; other methods fall through to the live skeleton. */
async function holdPostForPageLife(page, pathname) {
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      await new Promise((resolve) => page.once('close', resolve));
    },
  );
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

/** `DOCS_MEMBER`'s limits: no override, the deployment's defaults in effect. */
const DOCS_MEMBER_LIMITS = {
  person: 'm-docs',
  override: {
    max_open_sessions: null,
    max_agents: null,
    max_lifetime_seconds: null,
    idle_shutdown_seconds: null,
    network_reach: null,
    environment_reach: null,
    disk_class: null,
  },
  defaults: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 604800,
    idle_shutdown_seconds: 1800,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 604800,
    idle_shutdown_seconds: 1800,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  },
};

/** `DOCS_MEMBER`'s things the administrator's view lists: one private, one disabled. */
const DOCS_TEAM_THINGS = [
  { kind: 'schedules', name: 'nightly-digest', owner: 'p-docs', enabled: true },
  { kind: 'presets', name: 'status-summary', owner: 'p-docs', enabled: false },
];

/** The agent templates the agents explorer frame draws (forced: the demo seeds one). */
const AGENT_TEMPLATES = [
  {
    name: 'status-digest',
    kind: 'echo',
    version: 3,
    owner: 'alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
  },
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

/** Serve the agent kinds: `echo` alone. */
async function stubAgentKinds(page) {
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

/** Serve the agent templates, the kinds and the caller's limits. */
async function stubAgentTemplates(page) {
  await stubGet(page, '/api/agents', { items: AGENT_TEMPLATES, total: AGENT_TEMPLATES.length });
  await stubAgentKinds(page);
  await stubOwnLimits(page, 1);
}

/** Serve the caller's own limits with `openSessions` of its five sessions open. */
async function stubOwnLimits(page, openSessions) {
  await stubGet(page, '/api/me/limits', {
    max_open_sessions: { limit: 5, used: openSessions },
    max_agents: { limit: 20, used: 3 },
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  });
}

/** The installed skills the agent editor's Skills picker offers (forced: the demo installs none). */
const INSTALLED_SKILLS = [
  { name: 'notes-helper', version: '1.2.0', description: 'Drafts notes from the open alerts.' },
  { name: 'style-check', version: '0.4.0', description: '' },
];

/** The stored files the agent editor's pickers draw folders from: the installed skills' place
 * among them, which the pickers leave out. */
const PICKER_STORED_FILES = [
  'guides/writing/README.md',
  'guides/writing/tone.md',
  'templates/status/summary.md',
  '.tai42-skills/notes-helper/1.2.0/SKILL.md',
].map((id) => ({
  id,
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  runs_as: null,
  runs_as_fingerprint: null,
  transferred_at: null,
  transferred_by: null,
}));

/** The saved agent's version body the Skills section frame opens: an installed skill pinned at
 * an older version than the one installed, and a folder of stored files. */
const PICKER_TEMPLATE_BODY = {
  kind: AGENT_TEMPLATES[0].kind,
  instructions: 'Summarise the open alerts.',
  environment: { image: null, packages: null },
  skills: [
    {
      name: 'notes-helper',
      item: 'notes-helper',
      version: '1.0.0',
      source: '.tai42-skills/notes-helper/1.0.0',
      files: ['.tai42-skills/notes-helper/1.0.0/SKILL.md'],
    },
    {
      name: 'writing',
      item: null,
      version: null,
      source: 'guides/writing',
      files: ['guides/writing/README.md', 'guides/writing/tone.md'],
    },
  ],
  kind_folders: [],
  tools: null,
  network: null,
  keep_running: false,
  kind_settings: {},
};

/** The saved agent as `GET /api/agents/{name}` returns it. */
const PICKER_TEMPLATE = {
  ...AGENT_TEMPLATES[0],
  ...PICKER_TEMPLATE_BODY,
  transferred_at: null,
  transferred_by: null,
};

/** Serve the agent editor's reads: the kinds, the installed skills, the stored files and the
 * saved agent with its history, the session acting as the agent's owner. */
async function stubAgentEditor(page) {
  await stubAgentTemplates(page);
  await stubSessionFields(page, { owner_user_id: PICKER_TEMPLATE.owner });
  await stubGet(page, '/api/skills', INSTALLED_SKILLS);
  await stubGet(page, '/api/storage/resources', { resources: PICKER_STORED_FILES });
  await stubGet(page, `/api/agents/${PICKER_TEMPLATE.name}`, PICKER_TEMPLATE);
  await stubGet(page, `/api/agents/${PICKER_TEMPLATE.name}/versions`, [
    {
      version: PICKER_TEMPLATE.version,
      body: PICKER_TEMPLATE_BODY,
      is_current: true,
      created_at: '2026-01-01T00:00:00Z',
      tags: [],
    },
  ]);
}

/** Open the agent editor picker whose field is `field`, in the section `section`. */
async function openEditorPicker(page, section, field) {
  const add = page.getByRole('region', { name: section }).getByRole('combobox', { name: field });
  await add.scrollIntoViewIfNeeded();
  await add.click();
  await page.getByRole('listbox').waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

/** The manifest MCP section the managed-entries frame shows, in the shapes the install writes:
 * a connector item's sub-service entry `<item>_<sub_service>`, an mcp-server item's own entry
 * that uses a connector (no sub-service), and a sub-service entry whose item is not installed. */
const MANAGED_MANIFEST = {
  mcp: [
    {
      title: 'tracker_issues',
      config: { type: 'http', url: 'https://mcp.example.com/issues' },
      include: ['create_issue', 'list_issues'],
      managed: { connector_id: 'tracker-oauth', sub_service: 'issues' },
    },
    {
      title: 'relay',
      config: { command: 'relay-server', env: { RELAY_REGION: '!ENV ${RELAY_REGION}' } },
      managed: { connector_id: 'tracker-oauth', sub_service: null },
    },
    {
      title: 'archive_files',
      config: { type: 'http', url: 'https://mcp.example.com/files' },
      managed: { connector_id: 'archive-oauth', sub_service: 'files' },
    },
  ],
  user_tools: [],
  extension_settings: {
    extensions_modules: [],
    backend_module: null,
    tools: [],
    mcp: [],
    api_tools: {},
  },
};

/** One installed-listing row of `ref` holding `items`. */
function installedListingRow(ref, items) {
  return {
    ref,
    version: '1.0.0',
    source: 'marketplace',
    delivery: 'package',
    installed_at: '2026-01-01T00:00:00Z',
    items,
    route_mounts: {},
    compat: { status: 'compatible', reason: null },
    latest: null,
    update_available: false,
    missing_upstream: false,
    incompatible_newer: null,
  };
}

/** The "MCP servers" block's Configuration card, which holds the config editor's entries. */
function managedEntriesCard(page) {
  return page
    .getByRole('region', { name: 'MCP servers' })
    .locator('.tai-card')
    .filter({ has: page.getByRole('heading', { name: 'Configuration', level: 3 }) });
}

/** Serve the MCP config editor's managed entries, the installs that wrote two of them, and the
 * uses-connector entry's env ref. */
async function stubManagedEntries(page) {
  await stubGet(page, '/api/manifest/preserved', MANAGED_MANIFEST);
  await stubGet(page, '/api/marketplace/installed', {
    installed: [
      installedListingRow('acme/tracker-connector', [{ kind: 'tool', name: 'tracker' }]),
      installedListingRow('acme/relay-mcp', [{ kind: 'mcp-server', name: 'relay' }]),
    ],
  });
  await stubGet(page, '/api/manifest/mcp-env-refs', [
    {
      var: 'RELAY_REGION',
      pointer: '/mcp/1/config/env/RELAY_REGION',
      has_default: false,
      set: false,
    },
  ]);
}

/** The forced channel route the stubbed conversation frames list. The live seeded routes'
 * threads are stamped when the runner drives their turns, so a frame that needs fixed threads
 * or records serves this route and its reads instead. */
const STUB_CHANNEL_ROUTE = {
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  owner: 'studio-docs',
  target_kind: 'agent',
  target_name: 'assistant',
  start_expr: null,
  reply_expr: null,
  runs_as: 'studio-docs',
  runs_as_fingerprint: 'fp-docs',
  initial_mode: 'agent',
  our_identity: '+10000000000',
  callback_url: null,
  turns_per_hour_override: null,
  reply_texts: null,
  locale: null,
  overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
};

// The bulk-reset frames select over three threads on the forced channel route above: enough
// for the header select-all, a multi-count action, and a result that mixes resets with one
// failure. Each thread's last activity is relative to the capture (like the pending-saves
// ages), so the list's relative "last spoke" labels read the same on every run.
const BULK_RESET_ROUTE = STUB_CHANNEL_ROUTE.route_name;
const BULK_RESET_THREADS = [
  { address: '+10000000001', minutesAgo: 12, messages: 4, delivery: 'delivered' },
  { address: '+10000000002', minutesAgo: 3 * 60, messages: 2, delivery: 'delivered' },
  { address: '+10000000003', minutesAgo: 2 * 24 * 60, messages: 7, delivery: 'failed' },
].map((thread) => ({ ...thread, thread_id: `${BULK_RESET_ROUTE}/${thread.address}` }));
/** The thread whose reset the result frame fails: a turn is in flight on it, so its DELETE
 * answers 409 with the skeleton's `{ error }` message. */
const BULK_RESET_FAILED_THREAD = BULK_RESET_THREADS[2].thread_id;
const BULK_RESET_FAILURE = 'This thread has a turn in flight; try again once it settles.';
/** The action that opens the confirm, and the confirm's own label; both name the count. */
const BULK_RESET_ACTION = `Reset selected (${BULK_RESET_THREADS.length})`;
const BULK_RESET_CONFIRM = `Reset ${BULK_RESET_THREADS.length} threads`;

/** The threads page the bulk-reset frames list, keeping only the threads in `present`. */
function bulkResetThreadsPage(present) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return pageOf(
    BULK_RESET_THREADS.filter((thread) => present.has(thread.thread_id)).map((thread) => ({
      thread_id: thread.thread_id,
      client_address: thread.address,
      last_activity_at: nowSeconds - thread.minutesAgo * 60,
      message_count: thread.messages,
      last_delivery_status: thread.delivery,
    })),
  );
}

/**
 * Serve the bulk-reset frames' doors: the forced route list, and the route's threads read
 * from a live set. With `answerDeletes`, the per-thread DELETE door is answered too: every
 * thread but the failing one resets and drops from the set, the failing one answers 409, and
 * no request reaches the live skeleton.
 */
async function stubBulkResetDoors(page, { answerDeletes }) {
  const present = new Set(BULK_RESET_THREADS.map((thread) => thread.thread_id));
  await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
  await page.route(
    (url) => url.pathname === `/api/conversations/${BULK_RESET_ROUTE}/threads`,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: bulkResetThreadsPage(present) } });
    },
  );
  if (!answerDeletes) return;
  await page.route(
    (url) => url.pathname === `/api/conversations/${BULK_RESET_ROUTE}/thread`,
    async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }
      const threadId = new URL(route.request().url()).searchParams.get('thread_id') ?? '';
      if (threadId === BULK_RESET_FAILED_THREAD) {
        await route.fulfill({ status: 409, json: { error: BULK_RESET_FAILURE } });
        return;
      }
      present.delete(threadId);
      await route.fulfill({
        json: {
          data: { removed: 1, route_name: BULK_RESET_ROUTE, thread_id: threadId, states_erased: 0 },
        },
      });
    },
  );
}

/** Tick every loaded thread through the header checkbox, then wait for the count action. */
async function selectAllThreads(page) {
  await page.getByRole('checkbox', { name: 'Select all threads' }).click();
  await page
    .getByRole('button', { name: BULK_RESET_ACTION })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

// The scene the `connections` frame stubs: two installed services — one connector of
// two ways, one of one way —, one uninstalled marketplace listing that ships a connector,
// a private connection, a replaced record beside it with its reason, and another
// administrator's connection shared with the deployment.
const CONNECTIONS_SCENE_CONNECTORS = [
  {
    id: 'acme_files',
    item: 'acme-files',
    display_name: 'Acme files',
    description: 'Read and write files in an Acme workspace.',
    icon_url: null,
    category: 'tools',
    cardinality: 'one',
    ways: [
      { id: 'oauth', label: 'Sign in with Acme', kind: 'oauth', fields: [] },
      {
        id: 'token',
        label: 'Access token',
        kind: 'form',
        fields: [{ key: 'token', label: 'Token', required: true, secret: true, target: 'header' }],
      },
    ],
    sub_services: [{ id: 'default', display_name: 'Files', description: '', scopes: [] }],
  },
  {
    id: 'acme_calendar',
    item: 'acme-calendar',
    display_name: 'Acme calendar',
    description: 'Read and create events in an Acme calendar.',
    icon_url: null,
    category: 'tools',
    cardinality: 'one',
    ways: [{ id: 'oauth', label: 'Sign in with Acme', kind: 'oauth', fields: [] }],
    sub_services: [{ id: 'default', display_name: 'Calendar', description: '', scopes: [] }],
  },
];

/** The scene's uninstalled marketplace listing: a descriptor-only server shipping a connector. */
const CONNECTIONS_SCENE_LISTING = {
  ref: 'acme/notes',
  namespace: 'acme',
  name: 'notes',
  display_name: 'Acme notes',
  icon_url: null,
  package: null,
  description: 'Read and write notes in an Acme notebook.',
  categories: ['tools'],
  tags: ['notes'],
  trust_tier: 'community',
  pricing: 'free',
  premium: false,
  latest_version: '1.0.0',
  downloads: 64,
  updated_at: '2026-08-01T00:00:00.000Z',
  kinds: [{ kind: 'mcp-server', count: 1, names: ['acme-notes'] }],
  groups: [],
  connectors: [{ item: 'acme-notes', connector: 'acme_notes' }],
};

/** A connection record of the scene. */
function sceneConnection(id, overrides) {
  return {
    connection_id: id,
    connector_id: 'acme_files',
    owner: 'alice',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@example.com',
    enabled_sub_services: ['default'],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    created_at: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

const CONNECTIONS_SCENE_CONNECTIONS = [
  sceneConnection('conn-files', { way: 'token', kind: 'form' }),
  sceneConnection('conn-calendar-replaced', {
    connector_id: 'acme_calendar',
    state: 'revoked',
    state_text: "replaced by Bob's shared connection on 2026-08-02",
    holds_slot: false,
  }),
  sceneConnection('conn-calendar-shared', {
    connector_id: 'acme_calendar',
    owner: 'bob',
    visibility: 'shared',
    account_identity: 'bob@example.com',
  }),
];

/** Stub the Connections scene's services, its uninstalled listing and its connections. */
async function stubConnectionsScene(page) {
  await stubGet(page, '/api/connections/connectors', {
    connectors: CONNECTIONS_SCENE_CONNECTORS,
    categories: [{ id: 'tools', display_name: 'Tools', sort_order: 1 }],
  });
  await stubGet(page, '/api/marketplace/search', {
    listings: [CONNECTIONS_SCENE_LISTING],
    total: 1,
    page: 1,
    page_size: 100,
  });
  await stubGet(page, '/api/connections', {
    items: CONNECTIONS_SCENE_CONNECTIONS,
    total: CONNECTIONS_SCENE_CONNECTIONS.length,
    unhealthy: 1,
  });
}

/** Pick `item` from the `service` row's actions in the `part` section, then wait for the
 * row's trigger to read `word` while its write is held in flight. */
async function makeHeldRowWrite(page, part, service, item, word) {
  const section = page.getByRole('region', { name: part });
  await section.getByRole('button', { name: `Actions for ${service}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
  await section
    .getByRole('button', { name: word })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page.mouse.move(0, 0);
}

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

const AUTHED_PAGES = [
  // The ExplorerView count summary ("N tools") proves the catalog rendered populated.
  // A specific tool NAME is not used as the marker: the explorer paginates at 24/page
  // (the default) and the demo registers more than a page of tools, so any one tool can
  // sit past page 1 and time out. The count summary lives in the controls header,
  // outside the paged body, and the [1-9] floor keeps the check strict (an empty catalog
  // renders no count at all, so a broken/empty screen still fails loudly).
  { name: 'tools', path: '/tools', wait: 'text=/[1-9]\\d* tools\\b/' },
  {
    name: 'tool-run',
    path: '/tools?tool=studio_demo_form',
    // The schema-driven auto-form (its "Run in background" button is unique to it).
    wait: 'button:has-text("Run in background")',
    // Fill the required `name` field with a real value, then run the tool, and
    // wait for the result card — a real, populated result, never an empty form
    // with a "required" validation error.
    action: async (page) => {
      await page.getByLabel('name', { exact: true }).fill('Ada');
      await page.getByRole('button', { name: 'Run', exact: true }).click();
      await page.locator('text=Result').first().waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The same auto-form with its run in flight: the Run button holds its pending state,
    // "Running…". The run's POST is held unanswered for the life of the page, so the
    // frame never races the result.
    name: 'tool-run-in-flight',
    path: '/tools?tool=studio_demo_form',
    wait: 'button:has-text("Run in background")',
    setup: (page) => holdPostForPageLife(page, '/api/run-tool'),
    action: async (page) => {
      await page.getByLabel('name', { exact: true }).fill('Ada');
      await page.getByRole('button', { name: 'Run', exact: true }).click();
      await page
        .getByRole('button', { name: 'Running…', exact: true })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      // Move the pointer off the button so it wears no hover paint.
      await page.mouse.move(0, 0);
    },
  },
  {
    // `model_call`'s run panel at its attachments field: an image link added through the
    // typed entry stands as its "Image URL" chip, then a link of another scheme is refused
    // and its refusal line stays under the entry. Nothing is run, so no model is called.
    name: 'tool-run-attach',
    path: '/tools?tool=model_call',
    wait: 'button:has-text("Run in background")',
    action: async (page) => {
      const entry = page.getByRole('textbox', { name: 'Image URL or stored file' });
      await entry.fill('https://example.com/status-chart.png');
      await entry.press('Enter');
      await page
        .getByRole('listitem')
        .filter({ hasText: 'https://example.com/status-chart.png' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await entry.fill('ftp://example.com/status-chart.png');
      await entry.press('Enter');
      await page
        .getByRole('alert')
        .filter({ hasText: "Type an image's http or https link" })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await entry.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.mouse.move(0, 0);
    },
  },
  {
    // The conversation-route CREATE dialog for a TOOL target, framing the door-contract
    // section: the execution key and the five inline jq fields (Start / Reply / Cancel /
    // Resume / Extras) a tool route carries. The action opens the dialog and drives the
    // pickers: target `studio_demo_echo`, the channel door on `web`, a typed identity and the
    // first listed execution key, then scrolls the section into view. Nothing is
    // submitted, so no backend state is touched. The first listed key varies with the
    // keys' creation times, so the frame is nondeterministic.
    name: 'conversation-route-tool-contract',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    nondeterministic: true,
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await fillWebDoor(page, dialog);
      await pickFirstExecutionKey(page, dialog);
      // The door-contract jq fields are the shot's subject: wait on the Reply-expression
      // field and scroll the execution key to the top so the section is framed.
      await routeDialogField(page, 'Reply expression', { group: true }).waitFor({
        state: 'visible',
        timeout: 8000,
      });
      await routeDialogField(page, 'Runs as').evaluate((el) => {
        el.scrollIntoView({ block: 'start' });
      });
      // Move the pointer off the dialog so no field wears the hover border.
      await page.mouse.move(0, 0);
    },
  },
  {
    // The CREATE dialog for an agent target framing its Reply texts group: the route's own
    // words for the platform's fixed participant replies, each blank input drawing the
    // built-in English. The action fills the required fields and two of the group's inputs. Nothing is
    // submitted, so no backend state is touched and the frame is deterministic.
    name: 'conversation-route-reply-texts',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: stubAgentTemplates,
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await pickRouteOption(page, dialog, 'Agent', 'status-digest v3');
      await fillWebDoor(page, dialog);
      const replyTexts = dialog.getByRole('group', { name: 'Reply texts' });
      await replyTexts
        .getByRole('textbox', { name: /^Failed turn\b/ })
        .fill('Something went wrong, please try again.');
      const pairingCode = replyTexts.getByRole('textbox', { name: /^Pairing code(?! refused)/ });
      await pairingCode.fill('Your code is {pairing_code}. It works until {expires_at}.');
      // Drop the focus and move the pointer off the dialog so no input wears the focus or
      // hover border, then scroll the group's heading and hint, which sit just above its
      // box, to the top of the dialog.
      await pairingCode.blur();
      await page.mouse.move(0, 0);
      await dialog.getByText('Reply texts', { exact: true }).evaluate((el) => {
        el.scrollIntoView({ block: 'start' });
      });
    },
  },
  {
    // The route CREATE dialog framing its Door group once the `web` channel is picked: the
    // "Our identity" field's description is that channel's own declared identity hint.
    name: 'conversation-route-channel-hint',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await fillWebDoor(page, dialog);
      await dialog
        .getByText('Any name you choose', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      // Drop the typed field's focus ring and the pointer's hover border from the frame.
      await dialog.getByRole('textbox', { name: 'Our identity' }).blur();
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Door', { group: true }),
  },
  {
    // The route CREATE dialog framing its Target group when the session may not list
    // agents: `GET /api/agents` answers 403, so the Agent picker draws its refused note.
    name: 'conversation-route-no-grant',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/agents',
        async (route) => {
          if (route.request().method() !== 'GET') {
            await route.fallback();
            return;
          }
          await route.fulfill({ status: 403, json: { error: 'Forbidden' } });
        },
      );
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await dialog
        .getByText('This session cannot list agents', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Target', { group: true }),
  },
  {
    // The route EDIT dialog framing its Runs as field for a session whose
    // stored route runs as another identity: the key is not a listed key of this session,
    // and the field says whose identity it is not. The routes list carries one stub route
    // the framed session's owner owns, bound to `svc-other`; the session answer is the live
    // one laid over with a fixed key and owner, so the owner's Edit shows on the row.
    name: 'conversation-route-key-not-own',
    path: '/conversations',
    wait: `button[aria-label="Edit route ${STUB_CHANNEL_ROUTE.route_name}"]`,
    setup: async (page) => {
      await stubGet(
        page,
        '/api/conversations',
        pageOf([{ ...STUB_CHANNEL_ROUTE, owner: FRAMED_SESSION_OWNER, runs_as: 'svc-other' }]),
      );
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
    },
    action: async (page) => {
      await page
        .getByRole('button', { name: `Edit route ${STUB_CHANNEL_ROUTE.route_name}` })
        .click();
      await page
        .getByRole('dialog')
        .getByText(
          `svc-other is not this session's identity (${FRAMED_SESSION_USER}), so the server will refuse it on save.`,
        )
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Runs as'),
  },
  {
    // The route CREATE dialog framing its Runs as field with this session's own
    // identity picked, for an api-key session whose owner holds no listed keys: the field
    // says the route runs as that identity with its live grants, and how to mint a
    // narrower key. The key list is stubbed empty and the session answer is the live one
    // laid over with the key's owner and principal.
    name: 'conversation-route-own-identity',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await stubGet(page, '/api/auth/tokens-payload', []);
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await pickRouteOption(
        page,
        dialog,
        'Runs as',
        `${FRAMED_SESSION_USER} — this session's identity`,
      );
      await dialog
        .getByText(
          `This runs as this session's own identity, ${FRAMED_SESSION_USER}, with its live grants.`,
          { exact: true },
        )
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Runs as'),
  },
  {
    // The route CREATE dialog framing its Target group on a Session target: the line under
    // the picker and one of the caller's open sessions picked. The session list is
    // stubbed; nothing is submitted.
    name: 'conversation-route-session-target',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await stubGet(page, '/api/sessions', { items: [DOCS_SESSION], total: 1 });
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Session');
      await pickRouteOption(page, dialog, 'Session', DOCS_SESSION_OPTION);
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Target', { group: true }),
  },
  {
    // The route CREATE dialog's Reply expression on a tool target, opened in the visual jq
    // editor with its Legend shown: the Data rows naming what `.` and `$turn` hold for a
    // tool, an agent and a session target. Nothing is submitted.
    name: 'conversation-route-reply-legend',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await dialog
        .getByRole('button', { name: 'Open the visual editor for Reply expression' })
        .click();
      await page.getByRole('button', { name: 'Legend', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Legend' })
        .getByText('Data', { exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog', { name: 'Legend' }),
  },
  {
    // The per-target config CREATE dialog on a tool target once a re-read of the tool
    // descriptions and of the states catalog failed: the dialog keeps the target and the
    // binding it drew, and its line above the content says the failed re-read with a Retry.
    // The re-reads are answered 503 (forced); nothing is submitted.
    name: 'conversation-config-refresh-failed',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      await page.getByRole('tab', { name: 'Per-target configs' }).click();
      const read = (pathname) =>
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === pathname &&
            response.request().method() === 'GET' &&
            response.ok(),
          { timeout: WAIT_TIMEOUT },
        );
      const opened = Promise.all([read('/api/tools/tags'), read('/api/states')]);
      await page.getByRole('button', { name: 'Create config' }).click();
      const dialog = page.getByRole('dialog');
      await pickRouteOption(page, dialog, 'Target kind', 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await opened;
      await failRereads(page, ['/api/tools/tags', '/api/states'], 'The service is restarting.');
      await dialog
        .getByText('Could not refresh', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // A member's "Limits…" dialog: its seven rows, each with its deployment default as its
    // placeholder, and the lines under the network reach, the environment reach and the
    // disk class. The members list and the person's limits are stubbed; nothing is saved.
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
        .getByRole('textbox', { name: 'Disk class' })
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
    // The add-schedule dialog framing its door-contract section: the execution-key picker
    // (the identity a recurring fire runs as) and the four door-contract jq fields (Start /
    // Cancel / Resume / Extras) a parkable-driving schedule carries. Needs the scheduling
    // backend the docs-demo boot installs so `GET /api/schedules` answers 200 and the page
    // offers the create dialog. The action opens the dialog, fills a name / tool / cron,
    // picks the first execution key, then waits on the contract section. Nothing is
    // submitted, so no schedule is created and the frame is deterministic.
    name: 'schedule-contract',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('nightly-refresh');
      await dialog.getByRole('combobox', { name: 'Tool' }).click();
      await page.getByRole('option', { name: 'studio_demo_echo' }).click();
      await dialog.getByLabel('Cron expression').fill('0 2 * * *');
      // The door-contract section is the shot's subject: its execution-key picker is the
      // section's stable, unique signal (the jq field labels appear twice — a Field label
      // and the visual jq editor's own label). Pick the first key so the shot shows a bound
      // execution identity beside the four jq fields.
      const executionKey = dialog.getByRole('combobox', { name: 'Runs as' });
      await executionKey.waitFor({ state: 'visible', timeout: 8000 });
      await executionKey.click();
      await page.getByRole('option').first().click();
    },
  },
  {
    // The add-schedule dialog on an Agent target: the agent picked from the forced agent list
    // with the line under its picker, and the Input (with its line) and the Start expression
    // in the place of the tool's arguments and four jq fields. Nothing is submitted.
    name: 'schedule-agent-target',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    setup: async (page) => {
      await stubGet(page, '/api/agents', { items: AGENT_TEMPLATES, total: AGENT_TEMPLATES.length });
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('morning-brief');
      await pickRouteOption(page, dialog, 'Target kind', 'Agent');
      await pickRouteOption(page, dialog, 'Agent', 'status-digest v3');
      await dialog.getByLabel('Input').fill('{ "text": "Summarise the night." }');
      await page.mouse.move(0, 0);
    },
  },
  {
    // The schedules table with one row of each kind the page renders: an interval, a cron, a
    // row carrying the backend's last scheduling failure, and a row each targeting an agent and
    // the caller's session. The listing and the session list are FORCED (the demo backend
    // seeds no schedule and records no failure); the rows are fixed, so the frame is
    // deterministic. The session is laid over with the rows' owner, so each row shows its
    // owner's actions. The table's card is framed, leaving out the live server clock.
    name: 'scheduling-rows',
    path: '/scheduling',
    wait: 'text=Every 3600s',
    setup: async (page) => {
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
      await stubGet(page, '/api/sessions', { items: [DOCS_SESSION], total: 1 });
      await page.route(
        (url) => url.pathname === '/api/schedules',
        (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({ json: { data: SCHEDULE_ROWS } })
            : route.fallback(),
      );
    },
    action: async (page) => {
      await page
        .locator('[data-testid="schedule-error-badge"]')
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.getByText('Session · assistant v2').waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('.tai-card:has(table)'),
  },
  {
    // The add-schedule dialog with a four-field cron expression submitted: the cron field shows
    // its length error and nothing is sent, so no schedule is created.
    name: 'schedule-cron-error',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('nightly-refresh');
      await dialog.getByRole('combobox', { name: 'Tool' }).click();
      await page.getByRole('option', { name: 'studio_demo_echo' }).click();
      await dialog.getByLabel('Cron expression').fill('0 2 * *');
      await dialog.getByRole('button', { name: 'Create schedule' }).click();
      const cronError = dialog.getByText(
        'Use 5 fields (minute hour day-of-month month day-of-week)',
        { exact: false },
      );
      await cronError.waitFor({ state: 'visible', timeout: 8000 });
      // The submit leaves the dialog scrolled to its footer; bring the cron field and its error
      // back to the middle of the dialog, where the operator reads them.
      await cronError.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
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
      await page.getByRole('tab', { name: 'Profiles' }).click();
      await page
        .locator('[data-testid="profile-row-production"]')
        .waitFor({ state: 'visible', timeout: 8000 });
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
      await page.getByRole('tab', { name: 'Profiles' }).click();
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
    // The agents explorer over the forced templates — one private, one shared with
    // everyone, one shared with named people — each row's name marked
    // (`data-testid="agent-name"`); the action waits for the last so the frame holds all three.
    name: 'agents',
    path: '/agents',
    wait: '[data-testid="agent-name"]',
    setup: stubAgentTemplates,
    action: async (page) => {
      await page
        .locator('[data-testid="agent-name"][data-agent="alert-relay"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // A new agent's Skills picker open: the Installed skills group, then Your folders, the
    // installed skills' place left out. The open list is the settled signal; the shot is the
    // viewport, which holds the list the popover draws outside the section.
    name: 'agent-skills-picker',
    path: '/agents?create=true',
    wait: 'text=Add a skill',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Skills', 'Add a skill');
      await page
        .getByRole('group', { name: 'Your folders' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // A saved agent's Skills section: its pinned installed skill reading the version a save
    // takes, an installed skill chosen in this edit, and its folder; framed as the section.
    name: 'agent-skills',
    path: `/agents?agent=${PICKER_TEMPLATE.name}`,
    wait: 'text=installed · v1.0.0 · saves as v1.2.0',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Skills', 'Add a skill');
      await page.getByRole('option', { name: 'style-check' }).click();
      await page
        .getByRole('region', { name: 'Skills' })
        .getByText('installed · v0.4.0')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) => page.getByRole('region', { name: 'Skills' }),
  },
  {
    // A new agent's Kind folders section with a folder chosen and its picker open over its
    // one group, Your folders; the shot is the viewport, which holds the open list.
    name: 'agent-kind-folders',
    path: '/agents?create=true',
    wait: 'text=Add a folder',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Kind folders', 'Add a folder');
      await page.getByRole('option', { name: 'templates/status' }).click();
      await page
        .getByRole('region', { name: 'Kind folders' })
        .getByRole('listitem')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await openEditorPicker(page, 'Kind folders', 'Add a folder');
    },
  },
  {
    // The sessions list: three sessions in three states under the count of open ones. The
    // listing and the limits are stubbed, so the rows and their times are fixed.
    name: 'sessions',
    path: '/sessions',
    wait: 'a[aria-label^="Open session ses-review,"]',
    setup: async (page) => {
      await stubGet(page, '/api/sessions', {
        items: LISTED_SESSIONS,
        total: LISTED_SESSIONS.length,
      });
      await stubOwnLimits(page, LISTED_SESSIONS.length);
    },
    action: async (page) => {
      await page
        .getByText(`${LISTED_SESSIONS.length} of 5 sessions open`)
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The open dialog on the seeded agent, its reads live; the box is enabled once the
    // version's own read lands. Framed as the dialog: the live list behind it carries the
    // times the runner opened its sessions at. Nothing is submitted.
    name: 'session-open',
    path: '/sessions',
    wait: 'a[aria-label^="Open session "]',
    action: async (page) => {
      await page.getByRole('button', { name: 'Open a session' }).click();
      const dialog = page.getByRole('dialog', { name: 'Open a session' });
      await pickRouteOption(page, dialog, 'Agent', 'assistant');
      await dialog
        .getByRole('combobox', { name: 'Version' })
        .filter({ hasText: 'v1 (active)' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await dialog
        .getByRole('checkbox', { name: 'Keep running between turns', disabled: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // One running session's page, whole: the timeline, the question its background work asks on
    // its card, the composer, and the rail. Nothing is answered or sent.
    name: 'session-detail',
    path: `/sessions?session=${RUNNING_SESSION.id}`,
    wait: '[data-testid="interaction-card"]',
    setup: (page) =>
      stubSessionPage(page, RUNNING_SESSION, RUNNING_SESSION_EVENTS, [SESSION_QUESTION]),
    action: (page) => settleSessionPage(page, RUNNING_SESSION),
  },
  {
    // An expired session's page: the line that says why, under its history, and its files, which
    // it still serves.
    name: 'session-expired',
    path: `/sessions?session=${EXPIRED_SESSION.id}`,
    wait: 'p[role="status"]:has-text("Expired")',
    setup: (page) => stubSessionPage(page, EXPIRED_SESSION, EXPIRED_SESSION_EVENTS),
    action: (page) => settleSessionPage(page, EXPIRED_SESSION),
  },
  {
    // A session's page whose turn holds a call its log kept no arguments of and a platform
    // call its log kept no result of: each card says what was not stored.
    name: 'session-calls-not-stored',
    path: `/sessions?session=${CALLS_SESSION.id}`,
    wait: 'span:has-text("Result not stored")',
    setup: (page) => stubSessionPage(page, CALLS_SESSION, CALLS_SESSION_EVENTS),
    action: async (page) => {
      await page
        .getByText('Arguments not stored', { exact: true })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await settleSessionPage(page, CALLS_SESSION);
    },
  },
  // The Doors page: the live door registry (`GET /api/doors`) as its read-only table; the
  // core always registers its doors, so the first row is the settled signal.
  { name: 'doors', path: '/doors', wait: 'table tbody tr' },
  {
    // The Presets screen's list — the two seeded `studio_demo_echo` presets (name +
    // fixed `message`) and the seeded saved model call, rendered by the presets router the
    // docs-demo manifest mounts. With NO `?preset=` selection the list is the FULL-WIDTH
    // master pane; the detail is deliberately not shot because its version-history panel renders each version's
    // server-stamped `created_at` (a per-run churn). The list columns (Name, Base tool,
    // Description, Active version, Tags, Extensions) carry no timestamps, so this shot is
    // deterministic — NO `nondeterministic` flag. Waits on the first seeded name link,
    // and the action requires the others so the frame is always the full seeded table.
    name: 'presets',
    path: '/presets',
    wait: 'a[aria-label="Open preset morning_greeting"]',
    action: async (page) => {
      for (const name of ['shift_handover', 'status_summary']) {
        await page
          .getByRole('link', { name: `Open preset ${name}` })
          .waitFor({ state: 'visible', timeout: 8000 });
      }
    },
  },
  {
    // The create-preset dialog's fixed-kwargs editor in its FIELDS view: a text row, a
    // number row, and a secret-reference row showing the committed env-key chip.
    name: 'preset-kwargs-fields',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await authorPresetKwargs(page);
      await frameKwargsEditor(page);
    },
  },
  {
    // The same authored kwargs, shown in the raw JSON view — the escape hatch for the
    // non-scalar values the rows do not edit inline.
    name: 'preset-kwargs-json',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      const dialog = await authorPresetKwargs(page);
      await dialog.getByRole('button', { name: 'JSON' }).click();
      await dialog.getByLabel('Fixed kwargs JSON').waitFor({ state: 'visible', timeout: 8000 });
      await frameKwargsEditor(page);
    },
  },
  {
    // The create-preset dialog authoring a saved model call, from its Base tool to its fixed
    // kwargs in the JSON view. The kwargs description lists the model call's inputs once its
    // schema is read. Nothing is submitted, so no model is called.
    name: 'preset-model-call',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('release_brief');
      await dialog
        .getByRole('textbox', { name: /Description/ })
        .fill('Writes a short brief of a release.');
      const baseTool = dialog.getByRole('combobox', { name: /Base tool/ });
      await baseTool.click();
      await page.getByRole('option', { name: 'model_call', exact: true }).click();
      await dialog
        .getByText('Base tool inputs: input, instructions, tools', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await dialog.getByRole('button', { name: 'JSON', exact: true }).click();
      const kwargs = dialog.getByRole('textbox', { name: 'Fixed kwargs JSON' });
      await kwargs.fill(
        [
          '{',
          '  "instructions": {',
          '    "content": "Write a brief of the release notes you are given."',
          '  },',
          '  "tools": ["studio_demo_echo"],',
          '  "max_steps": 5',
          '}',
        ].join('\n'),
      );
      await kwargs.blur();
      await page.mouse.move(0, 0);
      await fitInDialogBody(page, dialog.getByText('Base tool', { exact: true }), kwargs);
    },
  },
  {
    // The create-preset dialog after authoring the preset's input and output: an input
    // schema for what callers send, the input map that turns that input into the base
    // tool's arguments, and the output map that reshapes the tool's result. The section
    // runs from the Input schema label to the Output map; the viewport grows to hold it
    // whole and the Input schema field is scrolled to the dialog's top. Nothing is
    // submitted, so no backend state is touched.
    name: 'preset-maps',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('greet_visitor');
      await dialog.getByRole('textbox', { name: /Description/ }).fill('Greets a visitor by name.');
      await dialog.getByRole('combobox', { name: /Base tool/ }).click();
      await page.getByRole('option', { name: 'studio_demo_form' }).first().click();
      // Laid out by hand to fit the editor's ten rows, so the whole schema shows.
      await dialog
        .getByLabel('Input schema JSON')
        .fill(
          [
            '{',
            '  "type": "object",',
            '  "properties": {',
            '    "who": { "type": "string", "description": "Who to greet." }',
            '  },',
            '  "required": ["who"],',
            '  "additionalProperties": false',
            '}',
          ].join('\n'),
        );
      await dialog
        .getByTestId('binding-jq-input-map')
        .getByRole('textbox')
        .first()
        .fill('{name: .who, mood: "cheerful"}');
      const outputMap = dialog.getByTestId('binding-jq-output-map');
      await outputMap.getByRole('textbox').first().fill('{text: .greeting}');
      await outputMap.getByRole('textbox').first().blur();
      await page.mouse.move(0, 0);
      await fitInDialogBody(page, dialog.getByTestId('create-preset-input-schema'), outputMap);
    },
  },
  {
    // The create-preset dialog's state binding with one update: the forced `set_locale` update
    // template jq above on the seeded `notes` state, its Applies field set to the reply's delivery
    // outcome with the line that it applies only on a conversation turn, its adapter mapping (the
    // `locale` row, and `status` read-only as the platform sets it) and op id. The Updates group is
    // captured whole, fitted inside the dialog's scrolling body so its header covers none of it.
    // Nothing is submitted, so no backend state is touched.
    name: 'preset-state-updates',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/state-templates',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const data = body.data.map((template) =>
            template.name === 'preferences'
              ? { ...template, template_jq: PREFERENCES_UPDATE_JQ }
              : template,
          );
          await route.fulfill({ response, json: { ...body, data } });
        },
      );
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('remember_locale');
      await dialog.getByRole('combobox', { name: /Base tool/ }).click();
      await page.getByRole('option', { name: 'studio_demo_form' }).first().click();
      await dialog.getByRole('button', { name: 'Bind state (optional)' }).click();
      await dialog.getByRole('button', { name: 'Attach a state' }).click();
      await dialog.getByRole('combobox', { name: 'State' }).click();
      await page.getByRole('option', { name: 'notes', exact: true }).click();
      await dialog.getByRole('checkbox', { name: 'preferences' }).click();
      await dialog.getByRole('button', { name: 'Add update' }).click();
      await dialog.getByRole('combobox', { name: 'Applies' }).click();
      await page.getByRole('option', { name: "On the reply's delivery outcome" }).click();
      await dialog.getByTestId('adapter-platform-status').waitFor();
      await page.mouse.move(0, 0);
      const updates = dialog.getByRole('group', { name: 'Updates' });
      await fitInDialogBody(page, updates, updates);
    },
    frame: (page) => page.getByRole('dialog').getByRole('group', { name: 'Updates' }),
  },
  // --- States screens (the platform state store) -------------------------------
  // The nine frames the docs "## States" section shows, all under the seeded `notes`
  // state (the `docs-screenshots.sh` state-store seeding declares it, attaches a template, writes two subject
  // records and registers a consumer hook, and uploads the typed `display` template; the pending saves
  // and the held saves are forced payloads).
  // Each waits on a stable, populated element — a table row, a tab's populated control, or the record
  // page's own document/audit — never a bare timeout. The pending saves' ages are relative to the
  // capture. Both Records frames show the subjects' Updated timestamps, written by the seed at boot;
  // the held-line frame carries the `nondeterministic` flag.
  {
    // The states master list: the declared `notes` row with its subject-kind badges and
    // record/consumer counts.
    name: 'states-list',
    path: '/states',
    wait: '[data-testid="state-row-notes"]',
  },
  {
    // The Declaration tab: the base schema field tree beside the subject section (the
    // attached `preferences` subtree shows read-only). Waits on the subject-kinds control,
    // which only the loaded declaration renders.
    name: 'states-declaration',
    path: '/states?state=notes',
    wait: '[aria-label="Subject kinds"]',
  },
  {
    // The Templates tab: the state's attachments above the platform state templates. Waits on
    // the attached template name, rendered only for a non-empty attachments table.
    name: 'states-templates',
    path: '/states?state=notes&tab=templates',
    wait: 'text=preferences',
  },
  {
    // The state-template screen of the seeded unattached `display` template, whose typed
    // sections all render: the fields, Write policies, Parameters and the Trace writes line.
    // Waits on the Parameters heading and the trace line; the template card is captured whole.
    name: 'state-template-typed',
    path: '/states?template=display',
    wait: '[data-testid="template-trace"]',
    action: async (page) => {
      await page
        .getByRole('heading', { name: 'Parameters', level: 3 })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('[data-testid="state-template-detail"]'),
  },
  {
    // The Records tab: the subject lookup form above the state's subjects. The subjects
    // browser loads the default kind (`thread`) on mount, so the seeded subject key
    // proves the list rendered populated.
    name: 'states-records',
    path: '/states?state=notes&tab=records',
    wait: 'text=t-001',
  },
  {
    // The Consumers tab: everything that binds the state. Waits on the seeded hook's name
    // (the schedule family renders a muted unavailable row beside it — no backend here).
    name: 'states-consumers',
    path: '/states?state=notes&tab=consumers',
    wait: 'text=notes-updater',
  },
  {
    // The record page for one subject: its document, the fold-into card, and the Writes
    // audit. `t-002` was grown by a `set_by_key` delta, so the audit carries an
    // `api:states` row. Waits on the loaded document (the Erase action shows only for a
    // real record), then requires the `api:states` write badge so the audit table is
    // framed populated.
    name: 'states-record',
    path: '/states?state=notes&subject=thread:t-002&target=tool:studio_demo_echo',
    wait: 'button:has-text("Erase")',
    action: async (page) => {
      await page
        .getByText('api:states', { exact: true })
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The Pending saves card with a save awaiting its reply's outcome, a failed save and the
    // outstanding save held behind it, from the forced pending-saves payload above (the live
    // `notes` list stays beneath it). The card opens on its Failed tab; the action switches to
    // All outstanding so every row is framed, and waits for the newest save's row. The card is
    // captured whole.
    name: 'states-pending-saves',
    path: '/states',
    wait: '[data-testid="pending-saves-summary"]',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/state-pending-saves',
        (route) =>
          route.fulfill({
            json: {
              data: pendingSavesPage(new URL(route.request().url()).searchParams.get('status')),
            },
          }),
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: /^All outstanding/ }).click();
      await page
        .locator('#state-pending-saves')
        .getByRole('cell', { name: '43', exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('#state-pending-saves'),
  },
  {
    // The Records tab with the held line above the subjects table, from the live subjects page
    // with the forced `held` entries above. Waits on the line, which renders only for a held
    // subject, then on the listed subject it names. The Subjects card is captured whole, so the
    // line and the table it glosses are framed together.
    name: 'states-records-held',
    path: '/states?state=notes&tab=records',
    nondeterministic: true,
    wait: '[data-testid="held-subjects-line"]',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/states/notes/subjects',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          await route.fulfill({
            response,
            json: { ...body, data: { ...body.data, held: HELD_ON_SUBJECTS_PAGE } },
          });
        },
      );
    },
    action: async (page) => {
      await page.getByText('t-002').first().waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Subjects', level: 3 }) }),
  },
  {
    // The Check records card after a walk of the `notes` thread records: the live check page
    // with the forced misfit above added to its first page. The action runs the check and waits
    // for the misfit's row. The card is captured whole, so the summary and the misfits table are
    // framed without the subjects table above it.
    name: 'states-records-check',
    path: '/states?state=notes&tab=records',
    wait: 'h3:has-text("Check records against the schema")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/states/notes/records/check',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const first = !new URL(route.request().url()).searchParams.has('cursor');
          const items = first ? [CHECK_RECORDS_MISFIT, ...body.data.items] : body.data.items;
          await route.fulfill({ response, json: { ...body, data: { ...body.data, items } } });
        },
      );
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Check records', exact: true }).click();
      await page
        .getByTestId('check-summary')
        .filter({ hasText: '1 do not fit' })
        .waitFor({ state: 'visible', timeout: 8000 });
      await checkRecordsCard(page)
        .getByRole('button', { name: CHECK_RECORDS_MISFIT.subject.key, exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: checkRecordsCard,
  },
  {
    name: 'dashboard',
    path: '/observability',
    // The trend AreaChart renders only with a non-empty time series (real seeded
    // data), so its aria-label is proof the Dashboard is populated, not zeroed.
    wait: '[aria-label^="Runs over time"]',
    // Also require the by-model breakdown (a non-empty `byModel` result) so the
    // shot always carries both the trend and the "Cost by model" bars.
    action: async (page) => {
      await page
        .locator('[aria-label="Cost by model"]')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    name: 'dashboard-by-model-unavailable',
    path: '/observability',
    // The by-model card's degraded state: the notice text is the populated signal,
    // proving the card resolved to the unavailable branch rather than empty bars.
    wait: 'text=Per-model breakdown is unavailable for this range.',
    // Force the metrics fetch to a payload the live backend never returns, so the
    // unavailable branch renders deterministically (same override the e2e spec uses).
    // Matched on the pathname: the request carries a range query string.
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/observability/metrics',
        (route) => route.fulfill({ json: { data: BY_MODEL_UNAVAILABLE_METRICS } }),
      );
    },
    // The card sits below the fold; centre the notice so the shot shows it.
    action: async (page) => {
      await page
        .getByText('Per-model breakdown is unavailable for this range.')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // Waits on the newest seeded trace's row. The runs the seeding itself made are newer
    // and listed first, so the newest facts-only row, which follows that trace's row, is
    // brought into view: the frame always holds both kinds.
    name: 'runs',
    path: '/observability?tab=runs',
    wait: `[data-trace-id="${SEEDED_TRACE_ID}"]`,
    action: async (page) => {
      const facts = page.getByTestId('run-row-facts').first();
      await facts.waitFor({ state: 'visible', timeout: 8000 });
      await facts.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    },
  },
  {
    // The Runs tab over a failed run beside one that succeeded (forced: every seeded run
    // succeeds), the failed row's Error disclosure open on the failure's text.
    name: 'runs-error',
    path: '/observability?tab=runs',
    wait: `[data-run-id="${FAILED_RUN_ID}"]`,
    setup: (page) => stubGet(page, '/api/runs', RUNS_WITH_ERROR),
    action: async (page) => {
      const row = page.locator(`[data-run-id="${FAILED_RUN_ID}"]`);
      await row.locator('summary', { hasText: 'Error' }).click();
      await row
        .getByText('could not be read (HTTP 404)', { exact: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page.mouse.move(0, 0);
    },
  },
  {
    name: 'trace-llm-parts',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('gen'),
    action: async (page) => {
      await openSeededSpan(page, 'gen', SEEDED_PROMPT, 'finish: stop');
    },
  },
  {
    name: 'trace-references-recorded',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('summarise'),
    action: async (page) => {
      await openSeededSpan(
        page,
        'summarise',
        'Recorded with 1 reference to other steps.',
        SEEDED_REFERENCE_POINTER,
      );
    },
  },
  {
    name: 'trace-references-resolved',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('summarise'),
    action: async (page) => {
      await openSeededSpan(page, 'summarise', 'Recorded with 1 reference to other steps.');
      await showResolved(page, 'Full value assembled from 1 reference.');
    },
  },
  {
    name: 'trace-reference-missing',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('follow-up'),
    action: async (page) => {
      await openSeededSpan(page, 'follow-up', 'Recorded with 1 reference to other steps.');
      await showResolved(page, 'A referenced value is missing from the monitoring backend');
    },
  },
  // A non-empty `user_tools` renders the manifest JSON tree with that key; the "MCP
  // servers" block lists the mounted servers above its config editor; the Extensions
  // section lists the loaded `ask_external` and the manifest's extension settings.
  {
    name: 'manifest',
    path: '/manifest',
    wait: 'text=user_tools',
    action: async (page) => {
      await page
        .getByRole('region', { name: 'MCP servers' })
        .getByText('Mounted servers')
        .waitFor({ state: 'visible', timeout: 8000 });
      const section = page.getByRole('region', { name: 'Extensions' });
      await section.getByText('Loaded extensions').waitFor({ state: 'visible', timeout: 8000 });
      await section.getByText('ask_external').first().waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The MCP configuration over three managed entries, each read-only with its note: two
    // naming their install, the uses-connector one with its env checklist, and one whose
    // item the listing does not hold. Framed as the Configuration card alone: the block's
    // Mounted servers card reads the live MCP status, where the demo mounts none of them.
    name: 'manifest-managed-entries',
    path: '/manifest',
    wait: 'text=Installed from acme/relay-mcp, uses connector tracker-oauth — uninstall to remove',
    setup: stubManagedEntries,
    action: async (page) => {
      const section = managedEntriesCard(page);
      await section
        .getByText(
          'Installed from acme/tracker-connector, uses connector tracker-oauth (sub-service issues) — uninstall to remove',
        )
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await section.getByText('RELAY_REGION').waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await section
        .getByText('uninstall the item that installed this entry to remove', { exact: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: managedEntriesCard,
  },
  {
    // The Served endpoints registry: the sub-MCP list above its inline create form. The
    // runner seeds no sub-MCP, so the list's empty state is the settled signal.
    name: 'served-endpoints',
    path: '/served-endpoints',
    wait: 'text=No sub-MCP servers',
  },
  {
    // The Storage browser over the files the runner uploads through the storage door,
    // deep-linked to one: the list row and the detail's content both render.
    name: 'storage',
    path: '/storage?id=welcome-email.md',
    wait: '[aria-label="Open welcome-email.md"]',
    action: async (page) => {
      await page.locator('text=Subject:').first().waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The seeded `jq/gate` is named by the seeded `gate-watch` hook's condition, so its
    // Delete is refused and the dialog lists the hook. The dialog is captured whole.
    name: 'storage-delete-held',
    path: '/storage?id=jq/gate',
    wait: '[aria-label="Delete jq/gate"]',
    action: async (page) => {
      await page.getByRole('button', { name: 'Delete jq/gate' }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete resource' });
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await dialog
        .getByText('Still used by — remove these first:')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.getByRole('dialog', { name: 'Delete resource' }),
  },
  {
    name: 'system',
    // The Health badge (liveness probe) is the primary populated signal.
    path: '/system',
    wait: 'text=Healthy',
    // Also require a populated Plugin kinds row (the accounts provider string, which
    // only the kinds table carries) so the shot shows the ops page rendered with real
    // data, not the SPA index.html document.
    action: async (page) => {
      await page
        .locator('text=accounts-postgres')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The System page's "Plugin kinds" table — the same /system route as
    // above, but scrolled to and focused on the kinds card. The card queries
    // `GET /api/system/kinds` (the docs-demo mounts `system_kinds`), which returns
    // one row per pluggable kind and per gated feature; a failed query renders the card's own inline ErrorState
    // (NOT the global "Something went wrong" guard), so the wait selector below is
    // what proves the table is POPULATED — the accounts row's serving provider
    // `accounts-postgres`, a string only the kinds table carries.
    name: 'system-kinds',
    path: '/system',
    wait: 'text=accounts-postgres',
    // Scroll the "Plugin kinds" card to the top of the viewport so the shot frames
    // the full kinds table rather than the health card at the top of the page. A
    // forced `scrollIntoView({ block: 'start' })` is used over `scrollIntoViewIfNeeded`
    // because the card heading already sits within the 900px viewport, so the
    // conditional scroll would no-op and leave most of the table below the fold.
    action: async (page) => {
      await page.locator('h2:has-text("Plugin kinds")').evaluate((el) => {
        el.scrollIntoView({ block: 'start' });
      });
    },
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
  {
    // The Marketplace list: the minimal seeded registry (MARKETPLACE_URL) answers with
    // one published plugin, so the card is the same on every run.
    name: 'marketplace',
    path: '/marketplace',
    wait: 'text=Alerts Relay',
  },
  {
    // The Marketplace detail page's route-mounting install dialog for the seeded
    // generic route-carrying plugin (acme/alerts-relay), reached by deep-linking the
    // detail route then clicking Install. The dialog frames the whole flow the docs
    // describe: the resolved routes list, the per-item base-prefix input (remap), and
    // the public-route acceptance checkbox. The minimal seeded registry the runner
    // boots (MARKETPLACE_URL) answers the detail + preview deterministically — one
    // published version, fixed routes, no advisories — so the routes and the
    // public-acceptance gate render on every run (NO `nondeterministic` flag).
    name: 'marketplace-install',
    path: '/marketplace?plugin=acme/alerts-relay',
    // The detail page's Install button proves the listing loaded populated.
    wait: 'button:has-text("Install")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Install', exact: true }).click();
      const dialog = page.getByRole('dialog');
      // The per-item base input (prefix remap) and a resolved public route path
      // prove the preview resolved; the checkbox is the public-approval gate — the
      // three surfaces the shot must frame.
      await dialog.getByLabel('relay base').waitFor({ state: 'visible', timeout: 8000 });
      await dialog
        .getByText('/api/alerts/relay/inbound')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
      await dialog
        .getByText('I accept these routes are served without authentication')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The Connections screen: the services with their ways' badges and an uninstalled
    // listing's Install and connect, a private connection, a replaced record with its
    // reason, and a connection shared with the deployment. The shared row and the
    // listing's button are the settled signals.
    name: 'connections',
    path: '/connections',
    wait: 'text=Shared connections',
    setup: stubConnectionsScene,
    action: async (page) => {
      await page
        .getByRole('region', { name: 'Shared connections' })
        .getByText('bob@example.com')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page
        .getByRole('button', { name: 'Install and connect Acme notes' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The Your connections section while a row's share with everyone is in flight: the
    // row's actions trigger reads "Sharing…". The session acts as the row's owner, and the
    // share is held unanswered.
    name: 'connections-sharing',
    path: '/connections',
    wait: 'text=Shared connections',
    setup: async (page) => {
      await stubConnectionsScene(page);
      await stubSessionFields(page, { owner_user_id: 'alice' });
      await holdPostForPageLife(page, '/api/connections/conn-files/share');
    },
    action: (page) =>
      makeHeldRowWrite(page, 'Your connections', 'Acme files', 'Share with everyone', 'Sharing…'),
    frame: (page) => page.getByRole('region', { name: 'Your connections' }),
  },
  {
    // The Shared connections section while its owner's unshare is in flight: the row's
    // actions trigger reads "Unsharing…". The session acts as the shared row's owner (its
    // live answer laid over with that owner) and the unshare is held unanswered.
    name: 'connections-unsharing',
    path: '/connections',
    wait: 'text=Shared connections',
    setup: async (page) => {
      await stubConnectionsScene(page);
      await stubSessionFields(page, { owner_user_id: 'bob' });
      await holdPostForPageLife(page, '/api/connections/conn-calendar-shared/unshare');
    },
    action: (page) =>
      makeHeldRowWrite(page, 'Shared connections', 'Acme calendar', 'Unshare', 'Unsharing…'),
    frame: (page) => page.getByRole('region', { name: 'Shared connections' }),
  },
  {
    // The conversation monitor at its deepest level — the master/detail split the docs
    // describe — reached by the deep link the page's own thread rows write: the seeded
    // route's thread list on the leading edge, the seeded thread's transcript beside it.
    // The wait is the threads TABLE, which renders only for a non-empty listing (an empty
    // route renders "No threads yet" instead), and the action requires a rendered exchange
    // so the detail pane is a real transcript rather than a skeleton or an empty state.
    //
    // Nondeterministic: both panes label their instants RELATIVELY ("now", "2 minutes
    // ago") against the moment of capture, and the records are stamped server-side when
    // the runner drives their turns — so the labels differ every run. Gated out of the
    // automated pipeline (SKIP_NONDETERMINISTIC_SHOTS); recaptured on a manual full run
    // when the monitor's UI changes.
    name: 'conversations',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(CONVERSATION_ROUTE)}&thread=${encodeURIComponent(CONVERSATION_THREAD)}`,
    wait: '[data-testid="conversation-threads-table"]',
    action: async (page) => {
      await page
        .locator('[data-testid="conversation-exchange"]')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // A transcript whose visitor turn carries typed inbound attachments — a served image
    // inline and a document download chip — forced through a route override (the live demo
    // backend mints none). The record is stamped relative to the capture, so the frame is
    // the same on every run.
    name: 'conversation-inbound-attachments',
    path: `/conversations?route=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_ROUTE)}&thread=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_THREAD)}`,
    wait: '[data-testid="media-document"]',
    setup: async (page) => {
      const at = Math.floor(Date.now() / 1000) - ATTACHMENT_MINUTES_AGO * 60;
      await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/threads`,
        pageOf([
          {
            thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
            client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
            last_activity_at: at,
            message_count: 1,
            last_delivery_status: 'delivered',
          },
        ]),
      );
      await stubGet(page, `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/thread/mode`, {
        mode: 'agent',
        source: 'route',
      });
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/transcript`,
        pageOf([{ ...ATTACHMENT_TRANSCRIPT_RECORD, created_at: at, updated_at: at }], {
          order: 'desc',
          person_id: null,
        }),
      );
      await page.route(
        (url) => url.pathname.startsWith('/api/interactions/media/'),
        async (route) => {
          await route.fulfill({ contentType: 'image/png', body: ATTACHMENT_PNG });
        },
      );
    },
    // Centre the document chip so the image, its caption and the chip are all in frame.
    action: async (page) => {
      await page
        .getByRole('link', { name: 'report.pdf' })
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // A transcript whose visitor turns quote earlier messages, forced through route overrides
    // (the live demo backend runs no channel that quotes): a held quote with its text above the
    // message and a quote the thread does not hold, naming its id. The shot is the whole
    // transcript card, which runs past the viewport. The records are stamped relative to the
    // capture, so the frame is the same on every run.
    name: 'conversation-inbound-reply-to',
    path: `/conversations?route=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_ROUTE)}&thread=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_THREAD)}`,
    wait: '[data-testid="exchange-quote"][data-status="not_found"]',
    setup: async (page) => {
      const now = Math.floor(Date.now() / 1000);
      const records = REPLY_TO_TRANSCRIPT_RECORDS.map(({ minutesAgo, ...record }) => {
        const at = now - minutesAgo * 60;
        return { ...record, created_at: at, updated_at: at };
      });
      const newest = records[records.length - 1];
      await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/threads`,
        pageOf([
          {
            thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
            client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
            last_activity_at: newest.created_at,
            message_count: records.length,
            last_delivery_status: newest.delivery_status,
          },
        ]),
      );
      await stubGet(page, `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/thread/mode`, {
        mode: 'agent',
        source: 'route',
      });
      // The transcript door reads newest first; the page reverses it to reading order.
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/transcript`,
        pageOf([...records].reverse(), { order: 'desc', person_id: null }),
      );
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByTestId('conversation-transcript') })
        .last(),
  },
  {
    // A transcript carrying the platform's own sends beside a visitor turn, forced through
    // route overrides (the live demo backend records no channel sends). The two delivery
    // details are opened, and the shot is the whole transcript card, which runs past the
    // viewport. The records are stamped relative to the capture, so the frame is the same on
    // every run.
    name: 'conversation-transcript-sends',
    path: `/conversations?route=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_ROUTE)}&thread=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_THREAD)}`,
    wait: '[data-testid="exchange-mid-turn-send"]',
    setup: async (page) => {
      const records = sendsTranscriptRecords(Math.floor(Date.now() / 1000));
      const newest = records[records.length - 1];
      await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/threads`,
        pageOf([
          {
            thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
            client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
            last_activity_at: newest.created_at,
            message_count: records.length,
            last_delivery_status: newest.delivery_status,
          },
        ]),
      );
      await stubGet(page, `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/thread/mode`, {
        mode: 'agent',
        source: 'route',
      });
      // The transcript door reads newest first; the page reverses it to reading order.
      await stubGet(
        page,
        `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/transcript`,
        pageOf([...records].reverse(), { order: 'desc', person_id: null }),
      );
    },
    action: async (page) => {
      await openDeliveryDetail(page, 'Your weekly summary is ready.');
      await openDeliveryDetail(page, 'Your export link expires tomorrow.');
      await page
        .getByTestId('conversation-transcript')
        .getByText('Sent, outcome unknown')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByTestId('conversation-transcript') })
        .last(),
  },
  {
    // The thread list's multi-select surface over the forced route's three threads: the header
    // checkbox ticks every loaded row and reveals the "Reset selected (3)" danger action. The
    // DELETE capability the action is gated on comes from the full-admin key.
    name: 'conversation-bulk-reset-select',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: false });
    },
    action: selectAllThreads,
  },
  {
    // The "Reset selected threads" confirm, whose copy and confirm label name the count. It is
    // never confirmed, so nothing is deleted.
    name: 'conversation-bulk-reset-confirm',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: false });
    },
    action: async (page) => {
      await selectAllThreads(page);
      await page.getByRole('button', { name: BULK_RESET_ACTION }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: BULK_RESET_CONFIRM })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The per-item result of a confirmed reset: the stubbed DELETE door resets two threads,
    // which drop from the list, and answers 409 for the third, which stays as a failed row
    // with its reason and a Retry beside the "2 threads reset." summary.
    name: 'conversation-bulk-reset-result',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: true });
    },
    action: async (page) => {
      await selectAllThreads(page);
      await page.getByRole('button', { name: BULK_RESET_ACTION }).click();
      await page.getByRole('dialog').getByRole('button', { name: BULK_RESET_CONFIRM }).click();
      await page
        .getByTestId('conversation-bulk-reset-result')
        .getByRole('button', { name: 'Retry' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The entry-gate panel on the gated `relay` route: the "Require an entry code" box
    // ticked and the seeded `launch` code's row. Nondeterministic: the row's Created
    // instant is stamped when the runner mints the code, so it differs every run.
    // The words section under it draws a line only while the route has no words; `web-words`
    // stores them on this route, so they are stored first and both themes show the same.
    name: 'entry-gate',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_ROUTE)}`,
    wait: `${WEB_CHAT_PANEL} td:text-is("launch")`,
    setup: async (page) => {
      await storeWebWords(page, ENTRY_GATE_ROUTE);
    },
  },
  {
    // The panel on the ungated `relay-open` route, which holds no code.
    name: 'entry-gate-empty',
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_OPEN_ROUTE)}`,
    wait: `${WEB_CHAT_PANEL} >> text=No entry codes`,
  },
  {
    // The shown-once mint dialog on `relay-open`, after a real mint through the panel.
    // Nondeterministic: the minted code (and the chat link carrying it) is fresh each run.
    name: 'entry-gate-mint',
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(ENTRY_GATE_OPEN_ROUTE)}`,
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
  // --- Capability-scoped screens (authenticated as the seeded OWNED key) -------
  // These four carry `apiKey: OWNED_KEY`, so they render the scoped projection's
  // filtered view rather than the full-admin one. The owned key is NOT a full
  // projection, so its shell loads no plugins (the plugin registry is unprojected)
  // — the runner therefore skips the plugin-nav wait for them.
  {
    // The scoped tools page: the catalog is filtered to the projection's tools, and
    // the nav itself is trimmed to the covered tokens — this one shot demonstrates
    // both, so no separate scoped-nav shot is taken. Waits on the ExplorerView count
    // summary ("N tools") rather than a tool name: the explorer paginates at 24/page
    // and this projection covers the full registry (its tool-runs door widens it), so a
    // named tool can sit past page 1. The count summary sits outside the paged body, and
    // the [1-9] floor keeps the check strict (an empty projection renders no count).
    name: 'scoped-tools',
    path: '/tools',
    apiKey: OWNED_KEY,
    wait: 'text=/[1-9]\\d* tools\\b/',
  },
  {
    // The interactions inbox under the full key. Waits on the seeded pending question.
    name: 'interactions',
    path: '/interactions',
    wait: 'text=Approve the staging deploy',
  },
  {
    // The notifications inbox under the full key. Waits on the seeded notification.
    //
    // Nondeterministic: the row renders its server-stamped `created_at`, so the shown
    // timestamp differs every run. Gated out of the automated pipeline
    // (SKIP_NONDETERMINISTIC_SHOTS); recaptured on a manual full run.
    name: 'notifications',
    nondeterministic: true,
    path: '/notifications',
    wait: 'text=Your nightly export finished',
  },
  {
    // The scoped interactions inbox: the owned key reads only the asks it raised, so
    // only the pending question it raised renders. Waits on that question's text.
    name: 'scoped-interactions',
    path: '/interactions',
    apiKey: OWNED_KEY,
    wait: 'text=Approve the staging deploy',
  },
  {
    // The scoped notifications inbox: the owned key reads only the records it wrote, so
    // only the notification it recorded renders. Waits on that notification's message.
    //
    // Nondeterministic: the row renders its `created_at`, which the sink stamps
    // server-side (`datetime.now()`) at seed time — so the shown timestamp differs every
    // run. Gated out of the automated pipeline (SKIP_NONDETERMINISTIC_SHOTS); recaptured
    // on a manual full run when the inbox UI changes.
    name: 'scoped-notifications',
    nondeterministic: true,
    path: '/notifications',
    apiKey: OWNED_KEY,
    wait: 'text=Your nightly export finished',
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
  {
    // The Hooks registry: the seeded consumer hook's row above the register form.
    name: 'hooks',
    path: '/hooks',
    wait: 'text=notes-updater',
  },
  {
    // The trigger-link create flow: driven with the FULL key (the section + create
    // control show for a full/admin projection), the shot frames the create dialog's
    // QR step; the QR wait is the stable signal.
    //
    // Nondeterministic (like mint-claim-link): the QR encodes a freshly-minted random
    // token every run, so the automated pipeline skips it (SKIP_NONDETERMINISTIC_SHOTS).
    name: 'hooks-trigger-link',
    nondeterministic: true,
    path: '/hooks',
    wait: 'text=Trigger links',
    action: async (page) => {
      await page.getByRole('button', { name: 'Create trigger link' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Topic').fill('events.created');
      await dialog.getByLabel('Name', { exact: true }).fill(TRIGGER_LINK_NAME);
      await pickFirstExecutionKey(page, dialog);
      await dialog.getByRole('radio', { name: 'Permanent' }).click();
      await dialog.getByLabel('Tool params (JSON)').fill('{ "priority": "high" }');
      await dialog.getByRole('button', { name: 'Create link' }).click();
      await page
        .locator('[data-testid="trigger-link-qr"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    teardown: (page) => deleteRecord(page, `/api/hooks/trigger-links/${TRIGGER_LINK_NAME}`),
  },
  {
    // The register form's execution-key picker with a key chosen. Nothing is
    // submitted: a hook would survive into the second pass.
    //
    // Nondeterministic: the shot frames the FIRST execution key the picker lists, and
    // the key list is ordered by the keys' server-stamped creation time, so which key is
    // first varies run to run. Gated out of the automated pipeline
    // (SKIP_NONDETERMINISTIC_SHOTS); recaptured on a manual full run when the form UI
    // changes.
    name: 'hooks-execution-key',
    nondeterministic: true,
    path: '/hooks',
    wait: 'text=Register hook',
    action: async (page) => {
      const form = page.getByRole('form', { name: 'Register hook' });
      await form.getByLabel('Name').fill('notify-on-event');
      await form.getByLabel('Topic').fill('events.created');
      await form.getByRole('combobox', { name: 'Tool', exact: true }).click();
      await page.getByRole('option', { name: 'studio_demo_form' }).first().click();
      await pickFirstExecutionKey(page, form);
      // Wait on the picked value so the shot shows a bound key, not the placeholder.
      await form
        .getByRole('combobox', { name: 'Runs as' })
        .filter({ hasNotText: 'Select a key' })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The register form's Target group on a Session target: the line under the picker and
    // one of the caller's open sessions picked. The session list is stubbed; nothing is
    // submitted.
    name: 'hook-session-target',
    path: '/hooks',
    wait: 'text=Register hook',
    setup: async (page) => {
      await stubGet(page, '/api/sessions', { items: [DOCS_SESSION], total: 1 });
    },
    action: async (page) => {
      const form = page.getByRole('form', { name: 'Register hook' });
      await pickRouteOption(page, form, 'Target kind', 'Session');
      await pickRouteOption(page, form, 'Session', DOCS_SESSION_OPTION);
      await page.mouse.move(0, 0);
    },
    frame: (page) =>
      page
        .getByRole('form', { name: 'Register hook' })
        .locator('.tai-field:has(> span:text-is("Target"))'),
  },
];

/** The credential screen — captured SIGNED OUT (no seeded key). */
const PUBLIC_PAGES = [{ name: 'login', path: '/login', wait: 'text=Sign in to the Studio' }];

// Apply the ONLY filter (if set) to both page sets; an unknown name fails loudly so a
// typo never silently captures nothing. Every downstream guard and the capture loop
// read the FILTERED lists, so a frame a filtered run excludes needs none of its seeded
// prerequisites.
const AUTHED_RUN = ONLY ? AUTHED_PAGES.filter((entry) => ONLY.has(entry.name)) : AUTHED_PAGES;
const PUBLIC_RUN = ONLY ? PUBLIC_PAGES.filter((entry) => ONLY.has(entry.name)) : PUBLIC_PAGES;
if (ONLY) {
  const known = new Set([...AUTHED_PAGES, ...PUBLIC_PAGES].map((entry) => entry.name));
  const unknown = [...ONLY].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    console.error(`ONLY names unknown screen(s): ${unknown.join(', ')} — check the frame names.`);
    process.exit(1);
  }
}

// The conversations frame deep-links a runtime-seeded route + thread; require them only
// when that frame is actually in the run (the runner seeds and exports both, but a
// filtered run without conversations needs neither).
if (
  AUTHED_RUN.some((entry) => entry.name === 'conversations') &&
  (!CONVERSATION_ROUTE || !CONVERSATION_THREAD)
) {
  console.error(
    'STUDIO_CONVERSATION_ROUTE and STUDIO_CONVERSATION_THREAD are required: the runner ' +
      '(docs-screenshots.sh) seeds the conversation route and its threads, then exports both.',
  );
  process.exit(1);
}

// The entry-gate and words frames drill into the runtime-seeded web routes; require their
// names only when one of those frames is in the run.
if (
  AUTHED_RUN.some((entry) => entry.name.startsWith('entry-gate') || entry.name === 'web-words') &&
  (!ENTRY_GATE_ROUTE || !ENTRY_GATE_OPEN_ROUTE)
) {
  console.error(
    'STUDIO_ENTRY_GATE_ROUTE and STUDIO_ENTRY_GATE_OPEN_ROUTE are required: the runner ' +
      '(docs-screenshots.sh) seeds the two web routes and their entry gates, then exports both.',
  );
  process.exit(1);
}

// An entry that declares `apiKey` MUST resolve to a real key: a present-but-empty
// override (the runner did not export STUDIO_OWNED_KEY) would otherwise fall back
// to the full DEMO_KEY and silently mis-capture the scoped view. Fail loudly here.
const missingKey = AUTHED_RUN.find((entry) => 'apiKey' in entry && !entry.apiKey);
if (missingKey) {
  console.error(
    `${missingKey.name} declares a scoped apiKey but STUDIO_OWNED_KEY is unset — ` +
      'the runner (docs-screenshots.sh) mints and exports it before capture.',
  );
  process.exit(1);
}

const THEMES = /** @type {const} */ (['light', 'dark']);

/**
 * Wait until the page settles into EITHER its populated content or the loud error
 * card, then assert it is the populated one. A page that only errors, or never
 * renders its content, throws — no broken shot is ever captured.
 */
async function waitForPopulated(page, entry, theme) {
  const populated = page.locator(entry.wait).first();
  const errored = page.locator(ERROR_SELECTOR).first();
  // The race only needs the FIRST of the two to appear. Each waiter RESOLVES a
  // tag on either outcome (visible → its name, timeout → 'timeout') instead of
  // throwing, so the losing waiter's later timeout is a resolved value that is
  // simply discarded — no exception is ever swallowed, and no empty catch is
  // needed. The real outcome is re-asserted explicitly below.
  const settle = (locator, tag) =>
    locator.waitFor({ state: 'visible', timeout: WAIT_TIMEOUT }).then(
      () => tag,
      () => 'timeout',
    );
  await Promise.race([settle(populated, 'populated'), settle(errored, 'errored')]);

  if (await errored.isVisible()) {
    throw new Error(
      `${entry.name} (${theme}) rendered an error card ("Something went wrong") — refusing to ship a broken screenshot`,
    );
  }
  if (!(await populated.isVisible())) {
    throw new Error(
      `${entry.name} (${theme}) never rendered its populated content ("${entry.wait}") — refusing to ship a broken screenshot`,
    );
  }
}

/**
 * Frame a React Flow canvas so a TALL graph is captured WHOLE, not cut off.
 *
 * WHY: a canvas pane caps zoom at the canvas's `minZoom` (0.5) and this harness shoots
 * a FIXED 1440x900 viewport. A graph taller than the ~900px pane cannot fit at >= 0.5
 * zoom, so `fitView` centers it and the top/bottom overflow is transformed off-screen
 * — present in the DOM but clipped by the pane's overflow, so the fixed-viewport shot
 * captures only the pane and cuts the graph off. Rather than accept that clip, measure
 * the graph's content extent, pin the pane's transform to the content's top-left at 1:1
 * (shrinking only if the graph exceeds CANVAS_MAX_DIMENSION), and grow the browser
 * viewport to that extent — so the capture is COMPLETE and legible. Reads only React
 * Flow's stable public DOM (`.react-flow__viewport` / `.react-flow__node` transforms),
 * and self-guards: a route with no pane rendered is left exactly as-is.
 */
async function frameCanvasContent(page) {
  const viewport = page.locator('.react-flow__viewport');
  if ((await viewport.count()) === 0) return;
  const pane = viewport.first();
  // Measured in the pane's own (untransformed) node coordinates: each node carries its
  // position as an inline `translate(x, y)` and its rendered size as offsetWidth/Height.
  const content = await pane.evaluate((el) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of el.querySelectorAll('.react-flow__node')) {
      const match = /translate(?:3d)?\(\s*([-\d.]+)px,\s*([-\d.]+)px/.exec(node.style.transform);
      if (!match) continue;
      const x = parseFloat(match[1]);
      const y = parseFloat(match[2]);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + node.offsetWidth);
      maxY = Math.max(maxY, y + node.offsetHeight);
    }
    if (maxX === -Infinity) return null;
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  });
  if (!content) return;
  // 1:1 unless the graph is larger than the capture ceiling, then shrink to fit it.
  const scale = Math.min(
    1,
    CANVAS_MAX_DIMENSION / (content.width + CANVAS_PADDING * 2),
    CANVAS_MAX_DIMENSION / (content.height + CANVAS_PADDING * 2),
  );
  const box = {
    width: Math.max(VIEWPORT.width, Math.ceil(content.width * scale + CANVAS_PADDING * 2)),
    height: Math.max(VIEWPORT.height, Math.ceil(content.height * scale + CANVAS_PADDING * 2)),
  };
  // Grow the viewport BEFORE pinning the transform: resizing can trigger the pane's own
  // resize handling, so the transform is asserted last (after a settle) and wins.
  await page.setViewportSize(box);
  await page.waitForTimeout(200);
  await pane.evaluate(
    (el, { minX, minY, scale: s, pad }) => {
      el.style.transform = `translate(${pad - minX * s}px, ${pad - minY * s}px) scale(${s})`;
    },
    { minX: content.minX, minY: content.minY, scale, pad: CANVAS_PADDING },
  );
}

async function shoot(page, entry, theme, { awaitPluginNav }) {
  const url = `${STUDIO_URL}${entry.path}`;
  // `setup`, when present, runs BEFORE navigation so a route override is registered
  // in time to intercept the data fetch the page fires on mount (a forced payload
  // for a state the live demo backend does not produce naturally).
  if (entry.setup) await entry.setup(page);
  // `domcontentloaded`, not `networkidle`: the shell's InteractionsBadge holds a
  // persistent SSE stream open, so the network never goes idle.
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await waitForPopulated(page, entry, theme);
  // Deterministic sidebar: the reference plugin's "Reference" nav entry appears
  // only once the shell's plugin loader has committed the plugin's contributions,
  // which races the async bundle load. Every signed-in shot renders that sidebar,
  // so wait for the entry before shooting — otherwise the sidebar is present in
  // some shots and missing in others. The demo boot always loads the reference
  // plugin, so this entry always resolves. It renders under the single generic
  // "Plugins" section list; `exact` avoids the per-entry provenance badge link.
  //
  // The wait runs BEFORE the entry's action: an action that opens a modal dialog
  // hides the rest of the page from the accessibility tree (the sidebar gets
  // `aria-hidden`), so a role query for the nav entry would never match after it.
  // Once committed, the plugin's contributions stay, so the sidebar the shot
  // captures (behind an overlay or not) carries the entry either way.
  if (awaitPluginNav) {
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('list', { name: 'Plugins' })
      .getByRole('link', { name: 'Reference', exact: true })
      .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  }
  if (entry.action) await entry.action(page);
  // Let fonts/layout settle.
  await page.waitForTimeout(600);
  // Canvas routes only: frame the whole graph so a tall canvas is captured complete
  // rather than clipped at the pane's fitView min-zoom (see frameCanvasContent).
  if (entry.canvas) await frameCanvasContent(page);
  const file = `${OUT_DIR}/${entry.name}-${theme}.png`;
  // `frame`, when present, names the one element the shot captures whole (it may run
  // past the viewport); otherwise the shot is the fixed viewport.
  if (entry.frame) await entry.frame(page).screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: false });
  if (entry.teardown) await entry.teardown(page);
  console.log(`  ✓ ${file}`);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  // `--font-render-hinting=none` pins glyph rasterization to unhinted sub-pixel
  // geometry, so text renders identically regardless of the host's font-hinting
  // config and a regenerated shot diffs only where the UI actually changed.
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });

  for (const theme of THEMES) {
    console.log(`theme: ${theme}`);

    // Signed-in contexts, one per distinct credential (created lazily, reused). A
    // page's optional `apiKey` overrides the default full-privilege DEMO_KEY, so a
    // scoped/owned-key shot authenticates as that identity and renders its
    // capability-filtered view. The credential is seeded into sessionStorage BEFORE
    // any page script runs, so the shell reads it on first paint.
    const authedContexts = new Map();
    const contextForKey = async (key) => {
      const existing = authedContexts.get(key);
      if (existing) return existing;
      const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: theme });
      await context.addInitScript(
        ([k, v]) => globalThis.sessionStorage.setItem(k, v),
        [SESSION_KEY, key],
      );
      authedContexts.set(key, context);
      return context;
    };

    for (const entry of AUTHED_RUN) {
      // The automated pipeline skips the inherently-nondeterministic shots (a QR of a
      // freshly-minted random token) so re-runs don't churn; a manual full run
      // (SKIP_NONDETERMINISTIC_SHOTS unset) captures them when their dialog UI changes.
      if (SKIP_NONDETERMINISTIC && entry.nondeterministic) continue;
      const key = entry.apiKey ?? DEMO_KEY;
      const page = await (await contextForKey(key)).newPage();
      // Only the FULL-privilege session loads plugins (a scoped projection leaves the
      // plugin registry unprojected, so the shell skips it), so the plugin sidebar's
      // "Reference" nav entry is awaited only for the default key — a scoped shot
      // never renders it and must not wait on it.
      const awaitPluginNav = key === DEMO_KEY;
      await shoot(page, entry, theme, { awaitPluginNav });
      await page.close();
    }
    for (const context of authedContexts.values()) await context.close();

    // Signed-out context for the login screen — no shell, so no plugin sidebar.
    const participant = await browser.newContext({ viewport: VIEWPORT, colorScheme: theme });
    const participantPage = await participant.newPage();
    for (const entry of PUBLIC_RUN)
      await shoot(participantPage, entry, theme, { awaitPluginNav: false });
    await participant.close();
  }

  await browser.close();
  console.log('done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
