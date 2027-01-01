/**
 * The Doors screen: the doors the server's own modules register at boot.
 *
 * - doors — the door registry (`GET /api/doors`) on the Doors page.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  // The Doors page: the live door registry (`GET /api/doors`) as its read-only table; the
  // core always registers its doors, so the first row is the settled signal.
  { name: 'doors', path: '/doors', wait: 'table tbody tr' },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
