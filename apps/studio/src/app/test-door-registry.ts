/**
 * The door registry the shell tests serve: the page tokens the core's doors name, in the
 * registry's order, one door per page. `sessions` names a page this Studio does not hold.
 */
import type { DoorDeclaration } from '@tai42/api-client';

export const CORE_DOOR_PAGES = [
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
] as const;

/** A caller door named `name` whose records `studioPage` lists. */
export function doorNaming(name: string, studioPage: string | null): DoorDeclaration {
  return {
    name,
    identity: 'caller',
    thread: 'none',
    may_start: [],
    studio_page: studioPage,
    owner: 'core',
  };
}

/** The registry `GET /api/doors` answers with: one door per page of {@link CORE_DOOR_PAGES}. */
export const CORE_DOOR_REGISTRY = {
  doors: CORE_DOOR_PAGES.map((page) => doorNaming(`door:${page}`, page)),
};
