/**
 * The editor's *Skills* section: a picker over the installed skills and the folders of the
 * caller's stored files, and the chosen skills as chips with remove. An installed skill chosen
 * here takes its item as its name and holds the version the listing gave; a saved one keeps its
 * own name and shows the version it was pinned at.
 */
import { Field } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { type DraftSkill, type DraftStoredFolder, isInstalledSkill } from './agent-draft';
import { useInstalledSkills, useStoredFolders } from './agent-reads';
import { EditorSection } from './EditorSection';
import {
  installedSkillOption,
  installedSkillReading,
  pickerReadState,
} from './folder-picker-model';
import { type FolderChip, FolderChipList } from './FolderChipList';
import { FolderPicker, type FolderPickerGroup, type FolderPickerWords } from './FolderPicker';
import { storedFolderChip, yourFoldersGroup } from './stored-folder-picking';

const PICKER_WORDS: FolderPickerWords = {
  label: 'Add a skill',
  placeholder: 'Add an installed skill or a folder from your storage…',
  searchLabel: 'Search skills and folders',
  everyAdded: 'Every skill and folder is added',
  noItem: 'No installed skills and no folders in your storage',
};

export interface AgentSkillsSectionProps {
  readonly skills: readonly DraftSkill[];
  readonly onChange: (skills: DraftSkill[]) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AgentSkillsSection({
  skills,
  onChange,
  error,
  disabled,
}: AgentSkillsSectionProps): ReactNode {
  const installed = useInstalledSkills();
  const folders = useStoredFolders();
  const add = (skill: DraftSkill): void => {
    onChange([...skills, skill]);
  };
  const added = new Set(skills.filter(isInstalledSkill).map((skill) => skill.item));
  const installedGroup: FolderPickerGroup = {
    label: 'Installed skills',
    read: pickerReadState(installed),
    error: installed.error,
    retry: () => void installed.refetch(),
    loadingLine: 'Loading installed skills…',
    failedLine: 'Installed skills could not be loaded',
    items: installed.data?.length ?? 0,
    options: (installed.data ?? [])
      .filter((entry) => !added.has(entry.name))
      .map(installedSkillOption),
    onAdd: (item) => {
      const entry = installed.data?.find((each) => each.name === item);
      if (entry === undefined) throw new Error(`The installed skill ${item} is not listed.`);
      add({ name: item, item, version: entry.version, pinned: false });
    },
  };
  const storedSkills = skills.filter(
    (skill): skill is DraftStoredFolder => !isInstalledSkill(skill),
  );
  const chips = skills.map((skill): FolderChip => {
    const remove = (): void => {
      onChange(skills.filter((other) => other !== skill));
    };
    if (!isInstalledSkill(skill)) return storedFolderChip(skill, 'skill', remove);
    return {
      key: `item:${skill.item}`,
      name: skill.name,
      reading: installedSkillReading(skill, installed.data),
      removeLabel: `Remove skill ${skill.item}`,
      onRemove: remove,
    };
  });
  return (
    <EditorSection id="agent-skills" title="Skills">
      <Field label="Skills" group error={error}>
        <div className="tai-stack tai-stack-2">
          <FolderChipList
            title="Skills"
            empty="No skills. Add an installed skill or a folder from your storage."
            chips={chips}
            disabled={disabled}
          />
          <FolderPicker
            words={PICKER_WORDS}
            groups={[installedGroup, yourFoldersGroup(folders, storedSkills, add)]}
            disabled={disabled}
          />
        </div>
      </Field>
    </EditorSection>
  );
}
