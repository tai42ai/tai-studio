/** One field of a type's definition, drawn by its declared kind. */
import type { ConnectorDefinitionField, ListedConnector } from '@tai42/api-client';
import {
  Badge,
  Button,
  Checkbox,
  CodeEditor,
  CopyField,
  errorMessage,
  ErrorState,
  Field,
  isForbiddenError,
  type KeyValueRow,
  keyValueRowOmission,
  OutsideAccessNote,
  Skeleton,
  Textarea,
  TextInput,
  useApi,
  useFocusAfterRemove,
  useRegisterRefreshableRead,
  variablesQuery,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';

import { type FieldDraft, type Rowed, withRow } from './custom-connector-draft';

function PairRows({
  label,
  rows,
  onChange,
}: {
  readonly label: string;
  readonly rows: readonly Rowed<KeyValueRow>[];
  readonly onChange: (rows: readonly Rowed<KeyValueRow>[]) => void;
}): ReactNode {
  const focus = useFocusAfterRemove(rows.map(({ id }) => id));
  const change = (id: number, part: Partial<KeyValueRow>): void => {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...part } : row)));
  };
  return (
    <div className="tai-stack tai-stack-2">
      {rows.map((row, index) => {
        const place = String(index + 1);
        return (
          <div key={row.id} className="tai-stack tai-stack-1">
            <div className="tai-row">
              <Field label={`${label} ${place} name`} hideLabel style={{ flex: 1 }}>
                <TextInput
                  value={row.key}
                  placeholder="Name"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    change(row.id, { key: event.target.value });
                  }}
                />
              </Field>
              <Field label={`${label} ${place} value`} hideLabel style={{ flex: 1 }}>
                <TextInput
                  value={row.value}
                  placeholder="Value"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    change(row.id, { value: event.target.value });
                  }}
                />
              </Field>
              <Button
                ref={focus.removeRef(row.id)}
                type="button"
                aria-label={`Remove ${label} ${place}`}
                onClick={() => {
                  focus.removed(index);
                  onChange(rows.filter(({ id }) => id !== row.id));
                }}
              >
                Remove
              </Button>
            </div>
            <PairOmission rows={rows} index={index} label={label} />
          </div>
        );
      })}
      <div>
        <Button
          ref={focus.addRef}
          type="button"
          onClick={() => {
            onChange(withRow<KeyValueRow>(rows, { key: '', value: '' }));
          }}
        >
          {`Add ${label}`}
        </Button>
      </div>
    </div>
  );
}

/** Why a row is not sent, where it is not. */
function PairOmission({
  rows,
  index,
  label,
}: {
  readonly rows: readonly KeyValueRow[];
  readonly index: number;
  readonly label: string;
}): ReactNode {
  const omission = keyValueRowOmission(rows, index, label);
  if (omission === undefined) return null;
  return (
    <p role="status" className="tai-field-hint" style={{ margin: 0 }}>
      {omission}
    </p>
  );
}

/** The connectors a server may be given: those the caller reaches that hold one connection each. */
function pickable(connectors: readonly ListedConnector[]): Choice[] {
  return connectors
    .filter((connector) => !('connectable' in connector) && connector.cardinality === 'one')
    .map(({ id, display_name: name }) => ({ id, name }));
}

/** One thing a definition may name, by the id it is sent as. */
interface Choice {
  readonly id: string;
  readonly name: string;
  readonly secret?: boolean;
}

function ChoiceRow({
  choice: { id, name, secret = false },
  copyId,
  checked,
  onCheckedChange,
}: {
  readonly choice: Choice;
  readonly copyId: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}): ReactNode {
  const secretId = useId();
  return (
    <div className="tai-stack tai-stack-1">
      <div className="tai-row">
        <Checkbox
          label={name}
          aria-describedby={secret ? secretId : undefined}
          checked={checked}
          onCheckedChange={onCheckedChange}
        />
        {secret ? (
          <span id={secretId}>
            <Badge>Secret</Badge>
          </span>
        ) : null}
      </div>
      <CopyField value={id} idPrefix={copyId} />
    </div>
  );
}

function Choices({
  ids,
  listed,
  copyPrefix,
  onChange,
}: {
  readonly ids: readonly string[];
  readonly listed: readonly Choice[];
  readonly copyPrefix: string;
  readonly onChange: (ids: readonly string[]) => void;
}): ReactNode {
  // One the definition names and the list does not hold is named by its id, to be left out.
  const unlisted = ids
    .filter((id) => !listed.some((each) => each.id === id))
    .map((id) => ({ id, name: id }));
  const choices: readonly Choice[] = [...listed, ...unlisted];
  if (choices.length === 0) return <p style={{ margin: 0 }}>None</p>;
  return (
    <div className="tai-stack tai-stack-2">
      {choices.map((choice) => (
        <ChoiceRow
          key={choice.id}
          choice={choice}
          copyId={`${copyPrefix}-${choice.id}`}
          checked={ids.includes(choice.id)}
          onCheckedChange={(checked) => {
            onChange(checked ? [...ids, choice.id] : ids.filter((each) => each !== choice.id));
          }}
        />
      ))}
    </div>
  );
}

/** The variables in the caller's reach, read where a field picks among them. */
function VariableChoices({
  names,
  onChange,
}: {
  readonly names: readonly string[];
  readonly onChange: (names: readonly string[]) => void;
}): ReactNode {
  const api = useApi();
  const query = useQuery(variablesQuery(api));
  const refused = query.isError && isForbiddenError(query.error);
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && !refused,
    error: query.error,
    refetch: query.refetch,
  });
  if (refused) {
    return (
      <OutsideAccessNote>
        {names.length === 0 ? '' : `Picked: ${names.join(', ')}. `}
        Picking variables is outside your access — it needs read access to variables.
      </OutsideAccessNote>
    );
  }
  if (query.isPending) return <Skeleton height={64} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return (
    <Choices
      ids={names}
      listed={query.data.items.map(({ name, secret }) => ({ id: name, name, secret }))}
      copyPrefix="variable-name"
      onChange={onChange}
    />
  );
}

/** The one control of a field written as text. */
function TextControl({
  field,
  text,
  onChange,
  onEntered,
  onLeft,
}: {
  readonly field: ConnectorDefinitionField;
  readonly text: string;
  readonly onChange: (text: string) => void;
  readonly onEntered: () => void;
  readonly onLeft: () => void;
}): ReactNode {
  if (field.kind === 'code') {
    return <CodeEditor value={text} onChange={onChange} language={field.language ?? undefined} />;
  }
  if (field.kind === 'lines') {
    return (
      <Textarea
        value={text}
        spellCheck={false}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    );
  }
  return (
    <TextInput
      value={text}
      inputMode={field.kind === 'url' ? 'url' : 'text'}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onFocus={onEntered}
      onBlur={onLeft}
    />
  );
}

export function DefinitionField({
  field,
  draft,
  connectors,
  error,
  onChange,
  onEntered,
  onLeft,
}: {
  readonly field: ConnectorDefinitionField;
  readonly draft: FieldDraft;
  /** The connectors in the caller's reach, for a field that picks among them. */
  readonly connectors: readonly ListedConnector[];
  readonly error: string | undefined;
  readonly onChange: (draft: FieldDraft) => void;
  /** A one-line field took, and lost, the focus. */
  readonly onEntered: () => void;
  readonly onLeft: () => void;
}): ReactNode {
  return (
    <Field
      label={field.required ? field.label : `${field.label} (optional)`}
      description={field.help === '' ? undefined : field.help}
      group={draft.kind !== 'text'}
      error={error}
    >
      {draft.kind === 'text' ? (
        <TextControl
          field={field}
          text={draft.text}
          onChange={(text) => {
            onChange({ kind: 'text', text });
          }}
          onEntered={onEntered}
          onLeft={onLeft}
        />
      ) : draft.kind === 'pairs' ? (
        <PairRows
          label={field.label}
          rows={draft.rows}
          onChange={(rows) => {
            onChange({ kind: 'pairs', rows });
          }}
        />
      ) : field.kind === 'variables' ? (
        <VariableChoices
          names={draft.ids}
          onChange={(ids) => {
            onChange({ kind: 'ids', ids });
          }}
        />
      ) : (
        <Choices
          ids={draft.ids}
          listed={pickable(connectors)}
          copyPrefix="connector-id"
          onChange={(ids) => {
            onChange({ kind: 'ids', ids });
          }}
        />
      )}
    </Field>
  );
}
