/**
 * An editor section of stored folders, *Skills* or *Kind folders*: a picker over the folders
 * of the caller's stored files and the chosen ones as chips with remove. A chosen folder takes
 * its last path segment as its name, the one name the kind writes or reads it under.
 */
import type { AgentTemplateFolder } from '@tai42/api-client';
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

/** The words of one folders section. */
export interface FoldersSectionWords {
  readonly id: string;
  readonly title: string;
  /** What one chosen folder is, as its remove button names it. */
  readonly noun: string;
  /** The line shown while no folder is chosen. */
  readonly empty: string;
}

export const SKILLS_WORDS: FoldersSectionWords = {
  id: 'agent-skills',
  title: 'Skills',
  noun: 'skill',
  empty: 'No skills. Add a folder from your storage.',
};

export const KIND_FOLDERS_WORDS: FoldersSectionWords = {
  id: 'agent-kind-folders',
  title: 'Kind folders',
  noun: 'kind folder',
  empty: 'No kind folders. Add a folder from your storage.',
};

export interface AgentFoldersSectionProps {
  readonly words: FoldersSectionWords;
  readonly folders: readonly AgentTemplateFolder[];
  readonly onChange: (folders: AgentTemplateFolder[]) => void;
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

/** The stored folder a chosen folder gives: its last path segment as the name. */
export function folderOfPath(folder: string): AgentTemplateFolder {
  return { name: folder.slice(folder.lastIndexOf('/') + 1), source: folder };
}

function FolderChips({ words, folders, onChange, disabled }: AgentFoldersSectionProps): ReactNode {
  if (folders.length === 0) {
    return <p className="tai-muted">{words.empty}</p>;
  }
  return (
    <div className="tai-row" role="list" aria-label={words.title}>
      {folders.map((folder) => (
        <span key={folder.source} role="listitem" className="tai-chip tai-chip-static">
          <span className="tai-mono">{folder.name}</span>
          <span className="tai-muted">{folder.source}</span>
          <button
            type="button"
            className="tai-icon-btn"
            aria-label={`Remove ${words.noun} ${folder.source}`}
            disabled={disabled}
            onClick={() => {
              onChange(folders.filter((other) => other.source !== folder.source));
            }}
          >
            <CloseIcon />
          </button>
        </span>
      ))}
    </div>
  );
}

function AddFolder({ folders, onChange, disabled }: AgentFoldersSectionProps): ReactNode {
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
  const stored = storedFolders(files.data ?? []);
  const chosen = new Set(folders.map((folder) => folder.source));
  const options = stored
    .filter((folder) => !chosen.has(folder))
    .map((folder) => ({ value: folder, label: folder }));
  const placeholder = files.isPending
    ? 'Loading folders…'
    : stored.length === 0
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
        disabled={disabled || stored.length === 0}
        onValueChange={(folder) => {
          onChange([...folders, folderOfPath(folder)]);
        }}
        searchLabel="Search your folders"
      />
    </Field>
  );
}

export function AgentFoldersSection(props: AgentFoldersSectionProps): ReactNode {
  return (
    <EditorSection id={props.words.id} title={props.words.title}>
      <Field label={props.words.title} group error={props.error}>
        <div className="tai-stack tai-stack-2">
          <FolderChips {...props} />
          <AddFolder {...props} />
        </div>
      </Field>
    </EditorSection>
  );
}
