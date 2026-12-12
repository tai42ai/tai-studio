/**
 * The editor's *Skills* section: a picker over the folders of the caller's stored files and
 * the chosen ones as chips with remove. A skill takes its folder's last path segment as its
 * name, the name it is written under in the kind's skills directory.
 */
import type { AgentTemplateSkill } from '@tai42/api-client';
import {
  CloseIcon,
  errorMessage,
  ErrorState,
  Field,
  SearchableSelect,
  storedFileIds,
  storedFilesQuery,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { EditorSection } from './EditorSection';

export interface AgentSkillsSectionProps {
  readonly skills: readonly AgentTemplateSkill[];
  readonly onChange: (skills: AgentTemplateSkill[]) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

/** The folders of the given stored files: each file's path before its last segment, once each. */
export function storedFolders(ids: readonly string[]): string[] {
  const folders = new Set<string>();
  for (const id of ids) {
    const cut = id.lastIndexOf('/');
    if (cut > 0) folders.add(id.slice(0, cut));
  }
  return [...folders];
}

/** The skill a stored folder gives: its last path segment as the name. */
export function skillOfFolder(folder: string): AgentTemplateSkill {
  return { name: folder.slice(folder.lastIndexOf('/') + 1), source: folder };
}

function SkillChips({ skills, onChange, disabled }: AgentSkillsSectionProps): ReactNode {
  if (skills.length === 0) {
    return <p className="tai-muted">No skills. Add a folder from your storage.</p>;
  }
  return (
    <div className="tai-row" role="list" aria-label="Skills">
      {skills.map((skill) => (
        <span key={skill.source} role="listitem" className="tai-chip tai-chip-static">
          <span className="tai-mono">{skill.name}</span>
          <span className="tai-muted">{skill.source}</span>
          <button
            type="button"
            className="tai-icon-btn"
            aria-label={`Remove skill ${skill.source}`}
            disabled={disabled}
            onClick={() => {
              onChange(skills.filter((other) => other.source !== skill.source));
            }}
          >
            <CloseIcon />
          </button>
        </span>
      ))}
    </div>
  );
}

function AddSkill({ skills, onChange, disabled }: AgentSkillsSectionProps): ReactNode {
  const api = useApi();
  const files = useQuery({ ...storedFilesQuery(api), select: storedFileIds });
  if (files.isLoadingError) {
    return (
      <ErrorState
        message={`Your stored files could not be loaded: ${errorMessage(files.error)}`}
        onRetry={() => void files.refetch()}
      />
    );
  }
  const folders = storedFolders(files.data ?? []);
  const chosen = new Set(skills.map((skill) => skill.source));
  const options = folders
    .filter((folder) => !chosen.has(folder))
    .map((folder) => ({ value: folder, label: folder }));
  const placeholder = files.isPending
    ? 'Loading folders…'
    : folders.length === 0
      ? 'No folders in your storage'
      : options.length === 0
        ? 'Every folder is added'
        : 'Add a folder from your storage…';
  return (
    <Field label="Add a folder">
      <SearchableSelect
        options={options}
        value=""
        placeholder={placeholder}
        disabled={disabled || folders.length === 0}
        onValueChange={(folder) => {
          onChange([...skills, skillOfFolder(folder)]);
        }}
        searchLabel="Search your folders"
      />
    </Field>
  );
}

export function AgentSkillsSection(props: AgentSkillsSectionProps): ReactNode {
  return (
    <EditorSection id="agent-skills" title="Skills">
      <Field label="Skills" group error={props.error}>
        <div className="tai-stack tai-stack-2">
          <SkillChips {...props} />
          <AddSkill {...props} />
        </div>
      </Field>
    </EditorSection>
  );
}
