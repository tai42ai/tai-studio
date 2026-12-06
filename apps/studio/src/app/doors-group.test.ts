import type { DoorDeclaration } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { doorsGroupPages } from './doors-group';
import { LISTED_TOKENS } from './routes';

function door(name: string, studioPage: string | null): DoorDeclaration {
  return {
    name,
    identity: 'caller',
    thread: 'none',
    may_start: [],
    studio_page: studioPage,
    owner: 'core',
  };
}

/** The spine's doors' pages, in the registry's order (one door per page). */
const SPINE_PAGES = [
  'sessions',
  'agents',
  'presets',
  'storage',
  'tools',
  'conversations',
  'connections',
  'members',
  'doors',
  'scheduling',
  'states',
  'manifest',
  'settings',
  'marketplace',
  'servedEndpoints',
  'hooks',
  'interactions',
];

describe('doorsGroupPages', () => {
  it("draws the spine's group: Conversations, Scheduling, Served endpoints, Hooks, and sessions with no page", () => {
    const doors = SPINE_PAGES.map((page) => door(`d:${page}`, page));
    expect(doorsGroupPages(doors, LISTED_TOKENS)).toEqual([
      { kind: 'no-page', token: 'sessions' },
      { kind: 'page', token: 'conversations' },
      { kind: 'page', token: 'scheduling' },
      { kind: 'page', token: 'servedEndpoints' },
      { kind: 'page', token: 'hooks' },
    ]);
  });

  it('lists a page once whatever the number of doors naming it, and skips a door with none', () => {
    const doors = [door('hook', 'hooks'), door('system', null), door('trigger-link', 'hooks')];
    expect(doorsGroupPages(doors, LISTED_TOKENS)).toEqual([{ kind: 'page', token: 'hooks' }]);
  });

  it("names a plugin's page token the Studio does not hold", () => {
    expect(doorsGroupPages([door('channel:relay', 'relayLines')], LISTED_TOKENS)).toEqual([
      { kind: 'no-page', token: 'relayLines' },
    ]);
  });
});
