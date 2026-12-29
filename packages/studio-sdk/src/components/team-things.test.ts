import { describe, expect, it } from 'vitest';

import { rowActs, teamThingsEmpty, teamThingsLine, transferLine } from './team-things';

const ROW = { kind: 'presets', name: 'digest', owner: 'p-1', enabled: true };

describe('the team-things words and acts', () => {
  it("offers another maker's enabled row Transfer and Disable, a disabled one Transfer and Enable", () => {
    expect(rowActs(ROW, false)).toEqual(['transfer', 'disable']);
    expect(rowActs({ ...ROW, enabled: false }, false)).toEqual(['transfer', 'enable']);
  });

  it("offers the caller's own disabled row Enable alone", () => {
    expect(rowActs({ ...ROW, enabled: false }, true)).toEqual(['enable']);
  });

  it('words the own row apart from another person', () => {
    expect(teamThingsLine({ name: 'a@x.io', owners: ['p-1'], isOwn: false, told: 'owner' })).toBe(
      'Private things and disabled things of a@x.io. A shared thing that is enabled is not listed.',
    );
    expect(
      teamThingsLine({ name: 'a@x.io', owners: ['p-1'], isOwn: true, told: 'owner' }),
    ).toContain('Things of the account you are signed in as appear only where disabled');
    expect(teamThingsEmpty('a@x.io')).toBe('a@x.io has no private or disabled things.');
  });

  it('tells a schedule that it fires again on a key of its new owner, every other kind its sharing alone', () => {
    expect(transferLine('schedules', 'owner')).toBe(
      'The thing keeps its sharing; it fires again when its new owner sets a key of their own. Its owner is told.',
    );
    for (const kind of ['presets', 'trigger-links', 'connectors']) {
      expect(transferLine(kind, 'owner')).toBe('The thing keeps its sharing. Its owner is told.');
    }
  });

  it("tells a service principal's transfer that the administrators are told", () => {
    expect(transferLine('presets', 'administrators')).toBe(
      'The thing keeps its sharing. The administrators are told.',
    );
    expect(transferLine('hooks', 'administrators')).toBe(
      'The thing keeps its sharing; it fires again when its new owner sets a key of their own. The administrators are told.',
    );
  });

  it('tells a conversation route that it delivers again once its new owner names what they may use', () => {
    expect(transferLine('routes', 'owner')).toBe(
      "The route keeps its sharing; it delivers again when its new owner sets a key of their own and, where it names a session or another person's connection, one they may use. Its owner is told.",
    );
  });
});
