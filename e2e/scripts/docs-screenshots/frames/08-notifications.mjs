/**
 * The Notifications screen: the notification its seed records as the full key and as the owned
 * key.
 *
 * - notifications — the notifications inbox under the full key (nondeterministic: each row shows
 *   its server-stamped `created_at`).
 * - scoped-notifications — `/notifications` under the owned key: only the notification it
 *   recorded itself (it reads only its own records).
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { OWNED_KEY } from '../shared/capture-target.mjs';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The notifications inbox under the full key. Waits on the seeded notification.
    //
    // Nondeterministic: the row renders its server-stamped `created_at`, so the shown
    // timestamp differs every run. Gated out of the automated pipeline
    // (SKIP_NONDETERMINISTIC_SHOTS); recaptured on a manual full run.
    name: 'notifications',
    nondeterministic: true,
    path: '/notifications',
    wait: 'text=Your nightly export finished',
  },
  {
    // The scoped notifications inbox: the owned key reads only the records it wrote, so
    // only the notification it recorded renders. Waits on that notification's message.
    //
    // Nondeterministic: the row renders its `created_at`, which the sink stamps
    // server-side (`datetime.now()`) at seed time — so the shown timestamp differs every
    // run. Gated out of the automated pipeline (SKIP_NONDETERMINISTIC_SHOTS); recaptured
    // on a manual full run when the inbox UI changes.
    name: 'scoped-notifications',
    nondeterministic: true,
    path: '/notifications',
    apiKey: OWNED_KEY,
    seedVariables: ['STUDIO_OWNED_KEY'],
    wait: 'text=Your nightly export finished',
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
