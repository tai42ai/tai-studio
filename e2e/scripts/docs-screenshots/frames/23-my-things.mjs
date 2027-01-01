/**
 * The My things screen: what the owner of the capture's key owns, made by the other screens'
 * seeds; its own seed shares two of them.
 *
 * - my-things — the list under its Kind filter: things of different kinds, among them the agent
 *   `assistant` shared with one person, the file `release-notes.md` shared with everyone and
 *   private ones. The owner's sessions, whose names carry the time they were opened, stand in
 *   the rows past the viewport.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { WAIT_TIMEOUT } from '../shared/capture-target.mjs';

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    name: 'my-things',
    path: '/my-things',
    wait: 'role=cell[name="release-notes.md"]',
    action: async (page) => {
      for (const [name, sharedWith] of [
        ['assistant', '1 person'],
        ['release-notes.md', 'Everyone'],
        ['morning_greeting', 'Private'],
      ]) {
        await page
          .getByRole('row')
          .filter({ has: page.getByRole('cell', { name, exact: true }) })
          .getByRole('cell', { name: sharedWith, exact: true })
          .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      }
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
