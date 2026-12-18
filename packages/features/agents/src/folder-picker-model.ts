/**
 * The model behind the editor's *Skills* and *Kind folders* pickers: the folders of the caller's
 * stored files a template names by `source`, the state of each read a picker groups, the add
 * field's reading over its groups, and an installed skill's chip reading.
 */
import type { InstalledSkill } from '@tai42/api-client';
import type { SearchableSelectOption } from '@tai42/studio-sdk';

import type { DraftInstalledSkill, DraftStoredFolder } from './agent-draft';

/** The place the installed skills' files are kept, written only by the installer. */
export const INSTALLED_SKILLS_PLACE = '.tai42-skills';

function underInstalledSkills(folder: string): boolean {
  return folder === INSTALLED_SKILLS_PLACE || folder.startsWith(`${INSTALLED_SKILLS_PLACE}/`);
}

/**
 * The folders of the given stored files: each file's path before its last segment, once each,
 * less those under the installed skills' place.
 */
export function storedFolders(ids: readonly string[]): string[] {
  const folders = new Set<string>();
  for (const id of ids) {
    const cut = id.lastIndexOf('/');
    if (cut > 0) folders.add(id.slice(0, cut));
  }
  return [...folders].filter((folder) => !underInstalledSkills(folder));
}

/** The stored folder a chosen folder gives: its last path segment as the name. */
export function folderOfPath(folder: string): DraftStoredFolder {
  return { name: folder.slice(folder.lastIndexOf('/') + 1), source: folder };
}

/** An installed skill's option: its name, then its description where it has one. */
export function installedSkillOption({
  name,
  description,
}: InstalledSkill): SearchableSelectOption {
  return { value: name, label: description === '' ? name : `${name} — ${description}` };
}

/** Where one read of a picker stands. */
export type PickerReadState = 'loaded' | 'loading' | 'failed';

/**
 * A read is loaded once it holds data, a later re-read changing nothing of that; until then it
 * is loading while it fetches (its first read or a Retry's) and failed once its read failed.
 */
export function pickerReadState(read: {
  readonly data: unknown;
  readonly isFetching: boolean;
  readonly isError: boolean;
}): PickerReadState {
  if (read.data !== undefined) return 'loaded';
  return read.isError && !read.isFetching ? 'failed' : 'loading';
}

/** What the add field's reading counts of one group. */
export interface PickerGroupCount {
  readonly read: PickerReadState;
  /** The items its read gave, added or not. */
  readonly items: number;
  /** Its items not yet added. */
  readonly options: number;
}

/** The add field's three readings beyond its placeholder. */
export interface PickerFieldWords {
  readonly placeholder: string;
  /** Every group loaded, every item added. */
  readonly everyAdded: string;
  /** Every group loaded, no item. */
  readonly noItem: string;
}

export interface PickerFieldState {
  readonly text: string;
  readonly enabled: boolean;
}

/**
 * The add field: enabled with its placeholder while it has an option to add, and enabled reading
 * `everyAdded` once every read has loaded with each item added; disabled otherwise, reading
 * `noItem` where every read loaded no item, its placeholder while a read has not loaded.
 */
export function pickerFieldState(
  groups: readonly PickerGroupCount[],
  words: PickerFieldWords,
): PickerFieldState {
  if (groups.some((group) => group.options > 0)) {
    return { text: words.placeholder, enabled: true };
  }
  if (groups.some((group) => group.read !== 'loaded')) {
    return { text: words.placeholder, enabled: false };
  }
  return groups.some((group) => group.items > 0)
    ? { text: words.everyAdded, enabled: true }
    : { text: words.noItem, enabled: false };
}

/**
 * An installed skill's chip reading: its version — a saved skill's pinned one, a skill chosen in
 * this edit's as the listing gave it then — alone while the installed skills are not loaded, and
 * once they are, marked no longer installed where the listing lacks its item; otherwise a skill
 * chosen in this edit reads the installed version, and a saved one adds the version a save takes
 * where it differs.
 */
export function installedSkillReading(
  skill: DraftInstalledSkill,
  installed: readonly InstalledSkill[] | undefined,
): string {
  const entry = installed?.find((each) => each.name === skill.item);
  const { version } = skill;
  if (installed === undefined) return `installed · v${version}`;
  if (entry === undefined) return `installed · v${version} · no longer installed`;
  if (!skill.pinned) return `installed · v${entry.version}`;
  return entry.version === version
    ? `installed · v${version}`
    : `installed · v${version} · saves as v${entry.version}`;
}
