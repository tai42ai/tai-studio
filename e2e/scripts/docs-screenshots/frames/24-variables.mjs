/**
 * The Variables screen: the two variables its seed makes.
 *
 * - variables — the table with a plain variable, its value in the row, and a secret one, its
 *   value masked beside the Secret badge.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { WAIT_TIMEOUT } from '../shared/capture-target.mjs';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    name: 'variables',
    path: '/variables',
    wait: 'text=WEATHER_API_KEY',
    action: async (page) => {
      for (const [name, shown] of /** @type {const} */ ([
        ['REPORT_REGION', 'eu-west-1'],
        ['WEATHER_API_KEY', '••••••'],
        ['WEATHER_API_KEY', 'Secret'],
      ])) {
        await page
          .getByRole('row')
          .filter({ has: page.getByText(name, { exact: true }) })
          .getByText(shown, { exact: true })
          .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      }
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
