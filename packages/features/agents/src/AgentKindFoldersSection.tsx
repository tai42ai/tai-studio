/**
 * The editor's *Kind folders* section: a picker over the folders of the caller's stored files
 * alone — a kind folder takes no installed skill — and the chosen folders as chips with remove,
 * each named by its last path segment, the name the kind reads it by.
 */
import { Field } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { DraftStoredFolder } from './agent-draft';
import { useStoredFolders } from './agent-reads';
import { EditorSection } from './EditorSection';
import { SkillAndFolderChipList } from './SkillAndFolderChipList';
import { SkillAndFolderPicker, type SkillAndFolderPickerWords } from './SkillAndFolderPicker';
import { storedFolderChip, yourFoldersGroup } from './stored-folders';

const PICKER_WORDS: SkillAndFolderPickerWords = {
  label: 'Add a folder',
  placeholder: 'Add a folder from your storage…',
  searchLabel: 'Search your folders',
  everyAdded: 'Every folder is added',
  noItem: 'No folders in your storage',
};

export interface AgentKindFoldersSectionProps {
  readonly kindFolders: readonly DraftStoredFolder[];
  readonly onChange: (kindFolders: DraftStoredFolder[]) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AgentKindFoldersSection({
  kindFolders,
  onChange,
  error,
  disabled,
}: AgentKindFoldersSectionProps): ReactNode {
  const folders = useStoredFolders();
  const chips = kindFolders.map((folder) =>
    storedFolderChip(folder, 'kind folder', () => {
      onChange(kindFolders.filter((other) => other !== folder));
    }),
  );
  return (
    <EditorSection id="agent-kind-folders" title="Kind folders">
      <Field label="Kind folders" group error={error}>
        <div className="tai-stack tai-stack-2">
          <SkillAndFolderChipList
            title="Kind folders"
            empty="No kind folders. Add a folder from your storage."
            chips={chips}
            disabled={disabled}
          />
          <SkillAndFolderPicker
            words={PICKER_WORDS}
            groups={[
              yourFoldersGroup(folders, kindFolders, (folder) => {
                onChange([...kindFolders, folder]);
              }),
            ]}
            disabled={disabled}
          />
        </div>
      </Field>
    </EditorSection>
  );
}
