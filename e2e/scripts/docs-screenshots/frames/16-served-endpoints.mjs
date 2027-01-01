/**
 * The Served endpoints screen: empty, since no served endpoint is seeded.
 *
 * - served-endpoints — the Served endpoints registry: the sub-MCP list (empty) above its inline create form.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The Served endpoints registry: the sub-MCP list above its inline create form. No
    // sub-MCP is seeded, so the list's empty state is the settled signal.
    name: 'served-endpoints',
    path: '/served-endpoints',
    wait: 'text=No sub-MCP servers',
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
