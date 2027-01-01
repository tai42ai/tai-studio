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
 * FRAMES — one module per screen, `docs-screenshots/frames/<nn>-<screen>.mjs`, read in
 * name order, which is the capture's order. Each exports `AUTHED_FRAMES`, captured signed
 * in, and `PUBLIC_FRAMES`, captured signed out, both of the type `Frame` below.
 */
/** @import { BrowserContext, Locator, Page } from '@playwright/test' */
import { mkdir, readdir } from 'node:fs/promises';

import { chromium } from '@playwright/test';

import {
  CANVAS_MAX_DIMENSION,
  DEMO_KEY,
  STUDIO_URL,
  VIEWPORT,
  WAIT_TIMEOUT,
} from './docs-screenshots/shared/capture-target.mjs';

/**
 * One capture of a screen.
 *
 * @typedef {object} Frame
 * @property {string} name The PNG's name; the theme is appended.
 * @property {string} path The route it opens.
 * @property {string} wait A selector proving the screen rendered its POPULATED content (a real
 *   row, card, chart or result, not a spinner or an empty state). Every capture is also guarded
 *   against the shared loud `ErrorState` ("Something went wrong"): a page that renders one FAILS
 *   the run rather than shipping a broken shot.
 * @property {(page: Page) => Promise<void>} [setup] Runs before navigation, e.g. to register a
 *   route override that forces a payload the live backend does not produce.
 * @property {(page: Page) => Promise<void>} [action] Drives the page into its captured state.
 * @property {(page: Page) => Locator} [frame] Names the one element the shot captures whole;
 *   without it the shot is the viewport.
 * @property {(page: Page) => Promise<void>} [teardown] Runs after the shot and undoes what the
 *   frame wrote through the real doors.
 * @property {string} [apiKey] The key the frame signs in with, in place of the full-admin one.
 * @property {string[]} [seedVariables] The environment variables of the seed the frame reads; the
 *   run stops before its first shot when one of them is unset.
 * @property {boolean} [nondeterministic] True for a shot that differs every run (see
 *   `SKIP_NONDETERMINISTIC`).
 * @property {boolean} [canvas] True for a route whose main surface is a React Flow pane: the shot
 *   frames the whole graph first (see `frameCanvasContent`).
 */

/** The absolute directory the screenshots write to. */
function readOutDir() {
  const outDir = process.env.OUT_DIR;
  if (!outDir) {
    console.error(
      'OUT_DIR is required: set it to the absolute directory the screenshots write to.',
    );
    process.exit(1);
  }
  return outDir;
}

const OUT_DIR = readOutDir();

/** The margin left around the graph of a `canvas` route (see `frameCanvasContent`). */
const CANVAS_PADDING = 48;

/** sessionStorage key the SDK `useAuth` reads (mirrors e2e/tests/helpers.ts). */
const SESSION_KEY = 'tai-studio.apiKey';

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

const FRAMES_DIR = new URL('./docs-screenshots/frames/', import.meta.url);
/** @type {{ AUTHED_FRAMES: Frame[], PUBLIC_FRAMES: Frame[] }[]} */
const frameModules = [];
for (const file of (await readdir(FRAMES_DIR)).sort()) {
  if (file.endsWith('.mjs')) frameModules.push(await import(new URL(file, FRAMES_DIR).href));
}
const AUTHED_PAGES = frameModules.flatMap((module) => module.AUTHED_FRAMES);
const PUBLIC_PAGES = frameModules.flatMap((module) => module.PUBLIC_FRAMES);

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

// Required only of the frames in the run. A frame whose variable is unset would deep-link a
// record that names nothing, or sign in with the full key in place of the scoped one.
const unseeded = [...AUTHED_RUN, ...PUBLIC_RUN].flatMap((entry) =>
  (entry.seedVariables ?? [])
    .filter((variable) => !process.env[variable])
    .map((variable) => `${entry.name} reads ${variable}`),
);
if (unseeded.length > 0) {
  console.error(
    `The runner (docs-screenshots.sh) exports the seed's variables before the capture; unset: ${unseeded.join(', ')}.`,
  );
  process.exit(1);
}

const THEMES = /** @type {const} */ (['light', 'dark']);

/**
 * Wait until the page settles into EITHER its populated content or the loud error
 * card, then assert it is the populated one. A page that only errors, or never
 * renders its content, throws — no broken shot is ever captured.
 *
 * @param {Page} page
 * @param {Frame} entry
 * @param {string} theme
 */
async function waitForPopulated(page, entry, theme) {
  const populated = page.locator(entry.wait).first();
  const errored = page.locator(ERROR_SELECTOR).first();
  // The race only needs the FIRST of the two to appear. Each waiter RESOLVES a
  // tag on either outcome (visible → its name, timeout → 'timeout') instead of
  // throwing, so the losing waiter's later timeout is a resolved value that is
  // simply discarded — no exception is ever swallowed, and no empty catch is
  // needed. The real outcome is re-asserted explicitly below.
  const settle = (/** @type {Locator} */ locator, /** @type {string} */ tag) =>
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
 *
 * @param {Page} page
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
    /** @type {NodeListOf<HTMLElement>} */
    const nodes = el.querySelectorAll('.react-flow__node');
    for (const node of nodes) {
      const [, left, top] =
        /translate(?:3d)?\(\s*([-\d.]+)px,\s*([-\d.]+)px/.exec(node.style.transform) ?? [];
      if (left === undefined || top === undefined) continue;
      const x = parseFloat(left);
      const y = parseFloat(top);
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

/**
 * Open the frame's screen, drive it into its captured state and write its PNG.
 *
 * @param {Page} page
 * @param {Frame} entry
 * @param {string} theme
 * @param {{ awaitPluginNav: boolean }} options
 */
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
    /** @type {Map<string, BrowserContext>} */
    const authedContexts = new Map();
    const contextForKey = async (/** @type {string} */ key) => {
      const existing = authedContexts.get(key);
      if (existing) return existing;
      const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: theme });
      await context.addInitScript(
        ([k, v]) => globalThis.sessionStorage.setItem(k, v),
        /** @type {const} */ ([SESSION_KEY, key]),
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
