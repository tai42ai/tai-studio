/** Where a version's content comes from: a session's path, an upload, or a stored file or folder. */
import type { ReactNode } from 'react';

import { Field } from '../field';
import { TextInput } from '../inputs';
import { RadioGroup } from '../radio-group';
import type { PublishSource } from './publish-dialog-props';
import type { ChosenSource, PublishDraft } from './publish-draft';
import { UploadField } from './upload-field';

const STORED = 'Stored file or folder';

const SOURCES: readonly { readonly value: ChosenSource; readonly label: string }[] = [
  { value: 'upload', label: 'Upload' },
  { value: 'stored', label: STORED },
];

const PATH_HELP =
  'A folder or a file of your work in the workspace; the workspace itself is never published.';
const APP_PATH_HELP = 'A folder of the workspace, not one file.';

export interface SourceFieldsProps {
  readonly source: PublishSource;
  readonly kind: string;
  readonly draft: PublishDraft;
  readonly onChange: (changes: Partial<PublishDraft>) => void;
}

export function SourceFields({ source, kind, draft, onChange }: SourceFieldsProps): ReactNode {
  if (source.kind === 'stored') return null;
  if (source.kind === 'session') {
    return (
      <Field label="Path" description={kind === 'app' ? APP_PATH_HELP : PATH_HELP}>
        <TextInput
          value={draft.path}
          onChange={(event) => {
            onChange({ path: event.target.value });
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
    );
  }
  return (
    <>
      <Field label="Source" group>
        <RadioGroup
          options={SOURCES}
          value={draft.from}
          onValueChange={(value) => {
            onChange({ from: value === 'stored' ? 'stored' : 'upload' });
          }}
          orientation="horizontal"
        />
      </Field>
      {draft.from === 'upload' ? (
        <UploadField
          files={draft.files}
          onPick={(files) => {
            onChange({ files });
          }}
        />
      ) : (
        <Field
          label={STORED}
          description="A file or folder of Storage you can read. The files are copied; later changes to them are not published."
        >
          <TextInput
            value={draft.stored}
            onChange={(event) => {
              onChange({ stored: event.target.value });
            }}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      )}
    </>
  );
}
