import { describe, expect, it } from 'vitest';

import { doorsGroupPages } from './doors-group';
import { LISTED_TOKENS } from './routes';
import { CORE_DOOR_PAGES, doorNaming } from './test-door-registry';

describe('doorsGroupPages', () => {
  it("draws the core doors' group: Conversations, Scheduling, Served endpoints, Hooks, and sessions with no page", () => {
    const doors = CORE_DOOR_PAGES.map((page) => doorNaming(`d:${page}`, page));
    expect(doorsGroupPages(doors, LISTED_TOKENS)).toEqual([
      { kind: 'no-page', token: 'sessions' },
      { kind: 'page', token: 'conversations' },
      { kind: 'page', token: 'scheduling' },
      { kind: 'page', token: 'servedEndpoints' },
      { kind: 'page', token: 'hooks' },
    ]);
  });

  it('lists a page once whatever the number of doors naming it, and skips a door with none', () => {
    const doors = [
      doorNaming('hook', 'hooks'),
      doorNaming('system', null),
      doorNaming('trigger-link', 'hooks'),
    ];
    expect(doorsGroupPages(doors, LISTED_TOKENS)).toEqual([{ kind: 'page', token: 'hooks' }]);
  });

  it("names a plugin's page token the Studio does not hold", () => {
    expect(doorsGroupPages([doorNaming('channel:relay', 'relayLines')], LISTED_TOKENS)).toEqual([
      { kind: 'no-page', token: 'relayLines' },
    ]);
  });
});
