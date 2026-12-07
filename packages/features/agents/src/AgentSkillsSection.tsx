/**
 * The editor's *Skills* section: a picker over the caller's stored files and the chosen
 * ones as chips with remove. A skill takes its file's last path segment as its name, the
 * name it is written under in the kind's skills directory.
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

/** The skill a stored file gives: its last path segment as the name. */
export function skillOfFile(id: string): AgentTemplateSkill {
  const segments = id.split('/').filter((segment) => segment !== '');
  return { name: segments.at(-1) ?? id, source: id };
}

function SkillChips({ skills, onChange, disabled }: AgentSkillsSectionProps): ReactNode {
  if (skills.length === 0) {
    return <p className="tai-muted">No skills. Add files from your storage.</p>;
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
  const chosen = new Set(skills.map((skill) => skill.source));
  const options = (files.data ?? [])
    .filter((id) => !chosen.has(id))
    .map((id) => ({ value: id, label: id }));
  return (
    <Field label="Add a file">
      <SearchableSelect
        options={options}
        value=""
        placeholder={files.isPending ? 'Loading files…' : 'Add a file from your storage…'}
        disabled={disabled || files.isPending}
        onValueChange={(id) => {
          onChange([...skills, skillOfFile(id)]);
        }}
        searchLabel="Search your files"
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
