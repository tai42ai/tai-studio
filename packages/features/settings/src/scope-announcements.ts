/**
 * The screen-reader drag announcements for the access-control mapper, and the
 * zone-naming helper they read. What a drop did is asked of {@link resolveDrop}.
 */
import type { Active, Announcements, Over } from '@dnd-kit/core';

import { resolveDrop } from './scope-mapping';
import type { ChipData, ZoneRef } from './ScopeItemChip';

export function describeZone(zone: ZoneRef): string {
  switch (zone.kind) {
    case 'scope':
      return `scope ${zone.scopeId}`;
    case 'unassigned':
      return 'the Unassigned bucket';
    case 'public':
      return 'the Public zone';
  }
}

function zoneOf(over: Over): ZoneRef | undefined {
  return (over.data.current as { zone?: ZoneRef } | undefined)?.zone;
}

function describeOver(over: Over): string {
  const zone = zoneOf(over);
  return zone === undefined ? String(over.id) : describeZone(zone);
}

function dropActs(active: Active, over: Over): boolean {
  const chip = active.data.current as ChipData | undefined;
  const zone = zoneOf(over);
  return chip !== undefined && zone !== undefined && resolveDrop(chip, { zone }).kind !== 'noop';
}

export const announcements: Announcements = {
  onDragStart: ({ active }) =>
    `Picked up ${String(active.id)}. Use the arrow keys to move it over a scope or the Public zone, then press space to drop.`,
  onDragOver: ({ active, over }) =>
    over === null
      ? `${String(active.id)} is no longer over a drop zone.`
      : `${String(active.id)} is over ${describeOver(over)}.`,
  onDragEnd: ({ active, over }) =>
    over === null
      ? `Dropped ${String(active.id)}. It was not over a drop zone, so nothing changed.`
      : `Dropped ${String(active.id)} on ${describeOver(over)}${dropActs(active, over) ? '' : ', so nothing changed'}.`,
  onDragCancel: ({ active }) => `Cancelled dragging ${String(active.id)}.`,
};
