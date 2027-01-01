/**
 * The Storage screen: the files under `docs-demo/templates/` its seed uploads, and the hook it
 * registers to hold one of them.
 *
 * - storage — the Storage browser over the seeded files, with the seeded welcome-email.md open in
 *   the detail (deep-linked).
 * - storage-publish — the seeded release-notes.md open in the detail, down to its actions:
 *   Download, Share…, Publish… and Delete.
 * - storage-delete-held — the Delete dialog of the seeded `jq/gate`, refused because the seeded
 *   `gate-watch` hook's condition names it: the holder list.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { fitPage, WAIT_TIMEOUT } from '../shared/capture-target.mjs';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The Storage browser over the files the seed uploads through the storage door,
    // deep-linked to one: the list row and the detail's content both render.
    name: 'storage',
    path: '/storage?id=welcome-email.md',
    wait: '[aria-label="Open welcome-email.md"]',
    action: async (page) => {
      await page.locator('text=Subject:').first().waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // One seeded file's detail, whole: the actions stand under its content. The Share… action
    // follows the read of the file's owner.
    name: 'storage-publish',
    path: '/storage?id=release-notes.md',
    wait: '[aria-label="Publish release-notes.md"]',
    action: async (page) => {
      await page
        .getByRole('button', { name: 'Share release-notes.md' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page
        .getByText('Released {{ release_date }}')
        .first()
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await fitPage(page);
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
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
