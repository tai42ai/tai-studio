/**
 * The folders of the caller's stored files a template names by `source`: derived from the files
 * read, offered as the picker's *Your folders* group, and shown as a chosen folder's chip — the
 * folder's last path segment, then the folder.
 */
import type { UseQueryResult } from '@tanstack/react-query';

import type { DraftStoredFolder } from './agent-draft';
import { draftEntryKey } from './draft-entry-key';
import { pickerReadState } from './skill-and-folder-picker-state';
import type { SkillAndFolderChip } from './SkillAndFolderChipList';
import type { SkillAndFolderPickerGroup } from './SkillAndFolderPicker';

/** The place the installed skills' files are kept, written only by the installer. */
const INSTALLED_SKILLS_PLACE = '.tai42-skills';

function underInstalledSkills(folder: string): boolean {
  return folder === INSTALLED_SKILLS_PLACE || folder.startsWith(`${INSTALLED_SKILLS_PLACE}/`);
}

/**
 * The folders of the given stored files: every folder above a file, the outer one first,
 * once each, less those under the installed skills' place.
 */
export function storedFolders(ids: readonly string[]): string[] {
  const folders = new Set<string>();
  for (const id of ids) {
    for (let cut = id.indexOf('/', 1); cut > 0; cut = id.indexOf('/', cut + 1)) {
      folders.add(id.slice(0, cut));
    }
  }
  return [...folders].filter((folder) => !underInstalledSkills(folder));
}

/** The stored folder a chosen folder gives: its last path segment as the name. */
export function folderOfPath(folder: string): DraftStoredFolder {
  return { name: folder.slice(folder.lastIndexOf('/') + 1), source: folder };
}

/** The *Your folders* group: the stored folders not yet chosen, a choice added by `onAdd`. */
export function yourFoldersGroup(
  folders: UseQueryResult<string[]>,
  chosen: readonly DraftStoredFolder[],
  onAdd: (folder: DraftStoredFolder) => void,
): SkillAndFolderPickerGroup {
  const taken = new Set(chosen.map((folder) => folder.source));
  const all = folders.data ?? [];
  return {
    label: 'Your folders',
    read: pickerReadState(folders),
    error: folders.error,
    retry: () => void folders.refetch(),
    loadingLine: 'Loading your folders…',
    failedLine: 'Your stored files could not be loaded',
    items: all.length,
    options: all
      .filter((folder) => !taken.has(folder))
      .map((folder) => ({ value: folder, label: folder })),
    onAdd: (folder) => {
      onAdd(folderOfPath(folder));
    },
  };
}

/** A chosen folder's chip; `noun` is what the remove button names it. */
export function storedFolderChip(
  folder: DraftStoredFolder,
  noun: string,
  onRemove: () => void,
): SkillAndFolderChip {
  return {
    key: draftEntryKey(folder),
    name: folder.name,
    reading: folder.source,
    removeLabel: `Remove ${noun} ${folder.name}`,
    onRemove,
  };
}
