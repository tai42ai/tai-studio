import type { Active, Over } from '@dnd-kit/core';
import { describe, expect, it } from 'vitest';

import { announcements, describeZone } from './scope-announcements';
import type { ChipData, ZoneRef } from './ScopeItemChip';

function chipOf(origin: ZoneRef): Active {
  const chip: ChipData = { url: '/a', itemType: 'route', accessPattern: null, origin, methods: [] };
  return { id: '/a', data: { current: chip } } as unknown as Active;
}

function zoneOf(zone: ZoneRef): Over {
  return { id: 'zone', data: { current: { zone } } } as unknown as Over;
}

const S1: ZoneRef = { kind: 'scope', scopeId: 's1' };
const S2: ZoneRef = { kind: 'scope', scopeId: 's2' };
const UNASSIGNED: ZoneRef = { kind: 'unassigned' };
const PUBLIC: ZoneRef = { kind: 'public' };

describe('describeZone', () => {
  it('names every zone kind', () => {
    expect(describeZone({ kind: 'scope', scopeId: 's1' })).toBe('scope s1');
    expect(describeZone({ kind: 'unassigned' })).toBe('the Unassigned bucket');
    expect(describeZone({ kind: 'public' })).toBe('the Public zone');
  });
});

describe('announcements', () => {
  it('offers the scopes and the Public zone as targets, not the Unassigned bucket', () => {
    expect(announcements.onDragStart({ active: chipOf(S1) })).toBe(
      'Picked up /a. Use the arrow keys to move it over a scope or the Public zone, then press space to drop.',
    );
  });

  it.each([
    ['a mapped route on Unassigned', S1, UNASSIGNED, 'the Unassigned bucket'],
    ['a route on its own scope', S1, S1, 'scope s1'],
    ['a public route on the Public zone', PUBLIC, PUBLIC, 'the Public zone'],
  ])('says that a drop of %s changed nothing', (_case, origin, zone, name) => {
    expect(announcements.onDragEnd({ active: chipOf(origin), over: zoneOf(zone) })).toBe(
      `Dropped /a on ${name}, so nothing changed.`,
    );
  });

  it('names the zone alone for a drop that acts', () => {
    expect(announcements.onDragEnd({ active: chipOf(S1), over: zoneOf(S2) })).toBe(
      'Dropped /a on scope s2.',
    );
    expect(announcements.onDragEnd({ active: chipOf(S1), over: zoneOf(PUBLIC) })).toBe(
      'Dropped /a on the Public zone.',
    );
  });

  it('says that a drop off every zone changed nothing', () => {
    expect(announcements.onDragEnd({ active: chipOf(S1), over: null })).toBe(
      'Dropped /a. It was not over a drop zone, so nothing changed.',
    );
  });
});
