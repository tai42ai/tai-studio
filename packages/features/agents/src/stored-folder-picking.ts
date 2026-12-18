/**
 * The folders of the caller's stored files in a picker: their *Your folders* group over the
 * files read, and a chosen folder's chip — the folder's last path segment, then the folder.
 */
import type { UseQueryResult } from '@tanstack/react-query';

import type { DraftStoredFolder } from './agent-draft';
import { folderOfPath, pickerReadState } from './folder-picker-model';
import type { FolderChip } from './FolderChipList';
import type { FolderPickerGroup } from './FolderPicker';

/** The *Your folders* group: the stored folders not yet chosen, a choice added by `onAdd`. */
export function yourFoldersGroup(
  folders: UseQueryResult<string[]>,
  chosen: readonly DraftStoredFolder[],
  onAdd: (folder: DraftStoredFolder) => void,
): FolderPickerGroup {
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
): FolderChip {
  return {
    key: `source:${folder.source}`,
    name: folder.name,
    reading: folder.source,
    removeLabel: `Remove ${noun} ${folder.source}`,
    onRemove,
  };
}
