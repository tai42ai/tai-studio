/**
 * The login screen, captured signed out: the accounts provider's password form and the key form.
 * No shot opens `/login#claim=<token>`: the claim token is single-use and burns on first load, so
 * that page cannot be captured twice alike.
 *
 * - login — the credential screen, captured signed out.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */

/** @type {Frame[]} */
export const AUTHED_FRAMES = [];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [
  { name: 'login', path: '/login', wait: 'text=Sign in to the Studio' },
];
