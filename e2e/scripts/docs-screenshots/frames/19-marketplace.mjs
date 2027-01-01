/**
 * The Marketplace screen: the one plugin of the minimal registry the runner boots.
 *
 * - marketplace — the Marketplace list with the seeded generic plugin (acme/alerts-relay) from
 *   the minimal seeded registry.
 * - marketplace-install — the Marketplace detail page's route-mounting install dialog for the
 *   seeded generic plugin (acme/alerts-relay): the resolved routes, the per-item base-prefix
 *   remap input, and the public-route acceptance checkbox, all from the minimal seeded registry
 *   the runner boots (MARKETPLACE_URL).
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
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
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
