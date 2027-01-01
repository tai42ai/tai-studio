import { describe, expect, it } from 'vitest';

import { kindLabel, placeSentence, sortedPlaces } from './place-kinds';
import { place } from './test-utils';

const AGENTS_OWN =
  "What you set here counts for files that come through this route. The agent's own conversions do not, so a format not set here reaches the agent as it is.";

describe('the kinds of place', () => {
  it('stand by kind in their order, then by name, a kind with no name here last under its key', () => {
    const places = [
      place({ kind: 'relays', name: 'a' }),
      place({ kind: 'presets', name: 'b' }),
      place({ kind: 'agents', name: 'c' }),
      place({ kind: 'routes', name: 'e' }),
      place({ kind: 'routes', name: 'd' }),
    ];
    expect(sortedPlaces(places).map(({ kind, name }) => `${kindLabel(kind)} ${name}`)).toEqual([
      'Route d',
      'Route e',
      'Agent template c',
      'Preset b',
      'relays a',
    ]);
  });

  it.each([
    [
      'a route to a tool',
      { kind: 'routes', target: 'tool' },
      "The tool gets the result only if the route's Start expression passes it on.",
    ],
    [
      'a route to a model call',
      { kind: 'routes', target: 'model' },
      "The model gets the result only if the route's Start expression passes it on.",
    ],
    ['a route to an agent', { kind: 'routes', target: 'agent' }, AGENTS_OWN],
    ['a route to a session', { kind: 'routes', target: 'session' }, AGENTS_OWN],
    [
      'an agent template',
      { kind: 'agents', target: null },
      'Saving makes a new version. Sessions already open keep the old one.',
    ],
    [
      'a preset',
      { kind: 'presets', target: null },
      "Its tool gets the result only if the preset's Input map passes it on. Saving makes a new version.",
    ],
    ['a kind with no sentence', { kind: 'relays', target: null }, undefined],
  ])('say before a save what to know of %s', (_, overrides, sentence) => {
    expect(placeSentence(place(overrides))).toBe(sentence);
  });
});
