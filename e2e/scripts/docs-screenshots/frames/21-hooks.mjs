/**
 * The Hooks screen: the hooks the States and the Storage seeds register.
 *
 * - hooks — the Hooks registry with the seeded consumer hook (`notes-updater`).
 * - hooks-trigger-link / -execution-key — the mint→QR dialog, and the register form's
 *   execution-key picker.
 * - hook-session-target — the register form's Target group on a Session target, one open session
 *   picked from a stubbed session list (forced); nothing is submitted.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { deleteRecord, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { pickFirstExecutionKey, pickRouteOption } from '../shared/form-acts.mjs';
import { DOCS_SESSION, DOCS_SESSION_OPTION } from '../shared/open-session.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

/** The trigger link the `hooks-trigger-link` frame creates and its teardown deletes. */
const TRIGGER_LINK_NAME = 'events-link';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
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

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
