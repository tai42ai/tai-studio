/** What a custom connector is called and grouped under: its names, its description, its category. */
import type { ConnectorCategoryView } from '@tai42/api-client';
import { Button, Field, Select, TextInput } from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { ServerTexts } from './custom-connector-body';
import { type FilledDraft, NAME_LENGTH } from './custom-connector-draft';

const NAME_LINE = `A lower-case letter first, then lower-case letters, digits and single underscores, none at the end; at most ${String(NAME_LENGTH)}. Its tools are named <name>__<tool>, within 64 characters.`;

type NamesChange = Partial<Pick<FilledDraft, 'displayName' | 'name' | 'description' | 'category'>>;

/** The name its tools are served under; one already served opens to a rename on request. */
function NameField({
  value,
  standing,
  error,
  onChange,
}: {
  readonly value: string;
  /** The stored name; `null` for a new connector. */
  readonly standing: string | null;
  readonly error: string | undefined;
  readonly onChange: (name: string) => void;
}): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(standing !== null && value !== standing);
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (pressed) input.current?.focus();
  }, [pressed]);
  const readOnly = standing !== null && !renaming;
  return (
    <div className="tai-stack tai-stack-2">
      <Field label="Name" description={NAME_LINE} error={error}>
        <TextInput
          ref={input}
          value={value}
          readOnly={readOnly}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </Field>
      {readOnly ? (
        <div>
          <Button
            type="button"
            onClick={() => {
              setRenaming(true);
              setPressed(true);
            }}
          >
            Rename…
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function NamesPart({
  draft,
  standingName,
  categories,
  texts,
  onChange,
}: {
  readonly draft: FilledDraft;
  /** The stored name of the connector under edit; `null` for a new one. */
  readonly standingName: string | null;
  readonly categories: readonly ConnectorCategoryView[];
  readonly texts: ServerTexts;
  readonly onChange: (change: NamesChange) => void;
}): ReactNode {
  const displayError = texts.get('display_name');
  const categoryError = texts.get('category');
  return (
    <>
      <Field label="Display name" error={displayError}>
        <TextInput
          value={draft.displayName}
          autoComplete="off"
          onChange={(event) => {
            onChange({ displayName: event.target.value });
          }}
        />
      </Field>
      <NameField
        value={draft.name}
        standing={standingName}
        error={texts.get('name')}
        onChange={(name) => {
          onChange({ name });
        }}
      />
      <Field label="Description (optional)" error={texts.get('description')}>
        <TextInput
          value={draft.description}
          autoComplete="off"
          onChange={(event) => {
            onChange({ description: event.target.value });
          }}
        />
      </Field>
      <Field label="Category" error={categoryError}>
        <Select
          value={draft.category}
          options={categories.map(({ id, display_name: label }) => ({ value: id, label }))}
          onValueChange={(category) => {
            onChange({ category });
          }}
        />
      </Field>
    </>
  );
}
