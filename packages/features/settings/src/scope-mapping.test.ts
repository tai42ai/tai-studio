import type { DragEndEvent } from '@dnd-kit/core';
import { describe, expect, it, vi } from 'vitest';

import {
  chipFor,
  deriveMapperChips,
  dispatchDrop,
  dropFromDragEvent,
  mountForUrl,
  resolveDrop,
  scopeGroupsOf,
  type SubMcpMounts,
} from './scope-mapping';
import type { ChipData, ZoneRef } from './ScopeItemChip';

// Served values the server names; deliberately NOT `/app/<slug>` so a client that rebuilt
// the mount URL or pattern instead of reading them would fail these assertions.
const SERVED_URL = '/served/y';
const SERVED_PATTERN = '^/served/y/.*$';
const MOUNTS: SubMcpMounts = {
  y: {
    tools: ['t'],
    transport: 'http',
    mount_url: SERVED_URL,
    endpoint_url: SERVED_URL,
    access_pattern: SERVED_PATTERN,
  },
};

describe('resolveDrop', () => {
  const routeChip = (origin: ZoneRef): ChipData => ({
    url: '/c',
    itemType: 'route',
    accessPattern: null,
    origin,
    methods: ['GET'],
  });
  const subMcpChip = (origin: ZoneRef): ChipData => ({
    url: SERVED_URL,
    itemType: 'sub-mcp',
    accessPattern: SERVED_PATTERN,
    origin,
    methods: [],
  });

  it('tells the scope to keep the pattern the url of a route chip holds', () => {
    for (const origin of [
      { kind: 'scope', scopeId: 's1' },
      { kind: 'public' },
      { kind: 'unassigned' },
    ] satisfies ZoneRef[]) {
      expect(resolveDrop(routeChip(origin), { zone: { kind: 'scope', scopeId: 's2' } })).toEqual({
        kind: 'assign',
        body: { scope_id: 's2', url: '/c', keep_pattern: true },
      });
    }
  });

  it('carries the served access pattern for a sub-MCP chip dropped on a scope', () => {
    const action = resolveDrop(subMcpChip({ kind: 'unassigned' }), {
      zone: { kind: 'scope', scopeId: 's2' },
    });
    expect(action).toEqual({
      kind: 'assign',
      body: { scope_id: 's2', url: SERVED_URL, pattern: SERVED_PATTERN },
    });
  });

  it('is a no-op for a same-zone drop', () => {
    const action = resolveDrop(routeChip({ kind: 'scope', scopeId: 's1' }), {
      zone: { kind: 'scope', scopeId: 's1' },
    });
    expect(action).toEqual({ kind: 'noop' });
  });

  it('is a no-op when dropped on the unassigned bucket or off any zone', () => {
    expect(
      resolveDrop(routeChip({ kind: 'scope', scopeId: 's1' }), { zone: { kind: 'unassigned' } }),
    ).toEqual({
      kind: 'noop',
    });
    expect(resolveDrop(routeChip({ kind: 'scope', scopeId: 's1' }), null)).toEqual({
      kind: 'noop',
    });
  });

  it('pins a route chip dropped on the Public zone, keeping the pattern its url holds', () => {
    for (const origin of [
      { kind: 'scope', scopeId: 's1' },
      { kind: 'unassigned' },
    ] satisfies ZoneRef[]) {
      expect(resolveDrop(routeChip(origin), { zone: { kind: 'public' } })).toEqual({
        kind: 'pin',
        body: { url: '/c', keep_pattern: true },
      });
    }
  });

  it('pins a sub-MCP chip dropped on the Public zone with its served pattern', () => {
    expect(resolveDrop(subMcpChip({ kind: 'unassigned' }), { zone: { kind: 'public' } })).toEqual({
      kind: 'pin',
      body: { url: SERVED_URL, pattern: SERVED_PATTERN },
    });
  });

  it('is a no-op re-dropping a public chip onto the Public zone', () => {
    expect(resolveDrop(routeChip({ kind: 'public' }), { zone: { kind: 'public' } })).toEqual({
      kind: 'noop',
    });
  });
});

describe('dropFromDragEvent', () => {
  const chip: ChipData = {
    url: '/c',
    itemType: 'route',
    accessPattern: null,
    origin: { kind: 'unassigned' },
    methods: ['GET'],
  };
  const subMcp: ChipData = {
    url: SERVED_URL,
    itemType: 'sub-mcp',
    accessPattern: SERVED_PATTERN,
    origin: { kind: 'unassigned' },
    methods: [],
  };
  const event = (active: ChipData | undefined, zone: ZoneRef | undefined): DragEndEvent =>
    ({
      active: { data: { current: active } },
      over: zone === undefined ? null : { data: { current: { zone } } },
    }) as unknown as DragEndEvent;

  it('maps a route chip dropped over a scope to an assign action', () => {
    expect(dropFromDragEvent(event(chip, { kind: 'scope', scopeId: 's1' }))).toEqual({
      kind: 'assign',
      body: { scope_id: 's1', url: '/c', keep_pattern: true },
    });
  });

  it('carries the served access pattern from the event to the assign body', () => {
    expect(dropFromDragEvent(event(subMcp, { kind: 'scope', scopeId: 's2' }))).toEqual({
      kind: 'assign',
      body: { scope_id: 's2', url: SERVED_URL, pattern: SERVED_PATTERN },
    });
  });

  it('resolves a drop over the Public zone to a pin action', () => {
    expect(dropFromDragEvent(event(chip, { kind: 'public' }))).toEqual({
      kind: 'pin',
      body: { url: '/c', keep_pattern: true },
    });
  });

  it('is a no-op when released off any zone', () => {
    expect(dropFromDragEvent(event(chip, undefined))).toEqual({ kind: 'noop' });
  });

  it('is a no-op when the active chip carries no payload', () => {
    expect(dropFromDragEvent(event(undefined, { kind: 'scope', scopeId: 's1' }))).toEqual({
      kind: 'noop',
    });
  });
});

describe('dispatchDrop', () => {
  it('runs an assign action through the assign handler only', () => {
    const assign = vi.fn();
    const pin = vi.fn();
    dispatchDrop({ kind: 'assign', body: { scope_id: 's1', url: '/c' } }, { assign, pin });
    expect(assign).toHaveBeenCalledWith({ scope_id: 's1', url: '/c' });
    expect(pin).not.toHaveBeenCalled();
  });

  it('routes a pin action to the pin handler (the confirm), never the assign mutation', () => {
    const assign = vi.fn();
    const pin = vi.fn();
    const body = { url: SERVED_URL, pattern: SERVED_PATTERN };
    dispatchDrop({ kind: 'pin', body }, { assign, pin });
    expect(pin).toHaveBeenCalledWith(body);
    expect(assign).not.toHaveBeenCalled();
  });

  it('does nothing for a no-op action', () => {
    const assign = vi.fn();
    const pin = vi.fn();
    dispatchDrop({ kind: 'noop' }, { assign, pin });
    expect(assign).not.toHaveBeenCalled();
    expect(pin).not.toHaveBeenCalled();
  });
});

describe('scopeGroupsOf', () => {
  it('inverts the {url: scope_id} map into sorted per-scope url lists', () => {
    const groups = scopeGroupsOf({ '/b': 's1', '/a': 's1', '/app/x': 's2' });
    expect(groups.get('s1')).toEqual(['/a', '/b']);
    expect(groups.get('s2')).toEqual(['/app/x']);
  });
});

describe('served sub-MCP mounts', () => {
  it('names a url a sub-MCP mount only when a live mount is served at it', () => {
    expect(mountForUrl(SERVED_URL, MOUNTS)?.access_pattern).toBe(SERVED_PATTERN);
    expect(mountForUrl('/app/y', MOUNTS)).toBeNull();
    expect(chipFor(SERVED_URL, { kind: 'unassigned' }, MOUNTS)).toEqual({
      url: SERVED_URL,
      itemType: 'sub-mcp',
      accessPattern: SERVED_PATTERN,
      origin: { kind: 'unassigned' },
      methods: [],
    });
    expect(chipFor('/app/y', { kind: 'unassigned' }, MOUNTS).itemType).toBe('route');
  });

  it('surfaces an unmapped mount at its served url in the Unassigned bucket', () => {
    const chips = deriveMapperChips({}, [], [], MOUNTS, 'public');
    expect(chips.unassignedChips.map((chip) => chip.url)).toEqual([SERVED_URL]);
    const mapped = deriveMapperChips({ [SERVED_URL]: 's1' }, [], [], MOUNTS, 'public');
    expect(mapped.unassignedChips).toEqual([]);
  });

  it('lists a declared-public route apart and never as an Unassigned chip', () => {
    const route = (path: string, declared: boolean) => ({
      path,
      methods: ['GET'],
      mapped: null,
      tags: [],
      summary: '',
      action: null,
      declared_public: declared,
      role_reach: declared ? ('public' as const) : null,
    });
    const chips = deriveMapperChips(
      {},
      [route('/ready', true), route('/c', false), route('/health', true)],
      [],
      {},
      'public',
    );
    expect(chips.unassignedChips.map((chip) => chip.url)).toEqual(['/c']);
    expect(chips.declaredPublic.map((r) => r.path)).toEqual(['/health', '/ready']);
  });

  it('keeps the served public marker out of the scope zones, whatever it is named', () => {
    const chips = deriveMapperChips({ '/a': 'open', '/b': 's1' }, [], [], {}, 'open');
    expect(chips.realScopeIds).toEqual(['s1']);
  });
});
