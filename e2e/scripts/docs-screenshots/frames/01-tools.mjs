/**
 * The Tools screen: the reference plugin's demo tools and the built-in tools of the docs-demo
 * manifest. The scoped frame signs in as the runner's owned key.
 *
 * - tools — the tool list from `GET /api/tools` (demo/builtin tools).
 * - tool-run — `studio_demo_form`'s schema-driven auto-form, filled + run, so the shot shows a
 *   populated result card (never a required-field validation error). The auto-form is used rather
 *   than `studio_demo_echo`'s plugin panel because it is the form most tools have, and it needs
 *   no plugin.
 * - tool-run-in-flight — the same auto-form, filled + run, with the run's POST held unanswered:
 *   the Run button holds its pending state ("Running…").
 * - tool-run-attach — `model_call`'s run panel at its attachments field: an image link added
 *   through the typed entry as its "Image URL" chip, then a link of another scheme the entry
 *   refuses, its refusal line under it.
 * - scoped-tools — `/tools` under the owned key: the trimmed nav plus the catalog filtered to the
 *   projection's tools (one shot for both).
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { OWNED_KEY, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { holdPostForPageLife } from '../shared/route-stubs.mjs';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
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
    seedVariables: ['STUDIO_OWNED_KEY'],
    wait: 'text=/[1-9]\\d* tools\\b/',
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
