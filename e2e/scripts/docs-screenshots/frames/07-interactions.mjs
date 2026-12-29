/**
 * The Interactions screen: the pending question its seed raises as the full key and as the owned
 * key.
 *
 * - interactions — the interactions inbox under the full key.
 * - scoped-interactions — `/interactions` under the owned key: only the pending question it
 *   raised itself (it reads only the asks it raised).
 */
import { OWNED_KEY } from '../shared/capture-target.mjs';

export const AUTHED_FRAMES = [
  {
    // The interactions inbox under the full key. Waits on the seeded pending question.
    name: 'interactions',
    path: '/interactions',
    wait: 'text=Approve the staging deploy',
  },
  {
    // The scoped interactions inbox: the owned key reads only the asks it raised, so
    // only the pending question it raised renders. Waits on that question's text.
    name: 'scoped-interactions',
    path: '/interactions',
    apiKey: OWNED_KEY,
    seedVariables: ['STUDIO_OWNED_KEY'],
    wait: 'text=Approve the staging deploy',
  },
];

export const PUBLIC_FRAMES = [];
