/**
 * The System screen: the health, backend and plugin-kind routers of the docs-demo manifest.
 *
 * - system — the health badge (the health router is loaded before the SPA catch-all, so it
 *   renders ops text, not index.html) plus the populated Plugin kinds table.
 * - system-kinds — the same /system route scrolled to the "Plugin kinds" table, populated from
 *   `GET /api/system/kinds`.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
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
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
