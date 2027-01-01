/** The publication a publish goes into: one of the caller's own, or a new one's name and kind. */
import type { ReactNode } from 'react';

import { Field } from '../field';
import { TextInput } from '../inputs';
import {
  CONTENT_KIND_HELP,
  isContentKind,
  publicationKindChoices,
  publicationKindLabel,
  publicationNameHelp,
} from '../publication-words';
import { RadioGroup } from '../radio-group';
import { SearchableSelect } from '../searchable-select';
import { NEW_PUBLICATION, type PublishDraft, type PublishTarget } from './publish-draft';

export interface PublicationFieldsProps {
  readonly draft: PublishDraft;
  readonly onChange: (changes: Partial<PublishDraft>) => void;
  readonly target: PublishTarget;
  /** The names offered beside a new one. */
  readonly names: readonly string[];
  /** The opener fixes the publication. */
  readonly fixed: boolean;
  /** The kind a new publication has where its source allows one alone. */
  readonly onlyFiles: boolean;
  readonly domain: string;
}

function ShownKind({ kind }: { readonly kind: string }): ReactNode {
  return (
    <Field label="Kind">
      <TextInput value={publicationKindLabel(kind, [])} readOnly />
    </Field>
  );
}

export function PublicationFields({
  draft,
  onChange,
  target,
  names,
  fixed,
  onlyFiles,
  domain,
}: PublicationFieldsProps): ReactNode {
  return (
    <>
      {fixed ? (
        <Field label="Publication">
          <TextInput value={target.name} readOnly />
        </Field>
      ) : (
        <Field label="Publication">
          <SearchableSelect
            value={draft.chosen}
            onValueChange={(chosen) => {
              // An app's fields are filled from the publication they belong to.
              onChange({ chosen, start: undefined, port: undefined });
            }}
            searchLabel="Search publications"
            options={[
              { value: NEW_PUBLICATION, label: 'New publication…' },
              ...names.map((name) => ({ value: name, label: name })),
            ]}
          />
        </Field>
      )}
      {target.exists ? null : (
        <Field label="Name" description={publicationNameHelp(domain)}>
          <TextInput
            value={draft.name}
            onChange={(event) => {
              onChange({ name: event.target.value });
            }}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      )}
      {target.exists || onlyFiles ? (
        <ShownKind kind={target.kind} />
      ) : (
        <Field label="Kind" description={CONTENT_KIND_HELP} group>
          <RadioGroup
            options={publicationKindChoices([])}
            value={draft.kind}
            onValueChange={(kind) => {
              if (isContentKind(kind)) onChange({ kind });
            }}
            orientation="horizontal"
          />
        </Field>
      )}
    </>
  );
}
