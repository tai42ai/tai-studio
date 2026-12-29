/**
 * One row of the adapter mapping form: it picks ONE of three value sources for a
 * declared input key — a picked field (from the run's output / input schema), a
 * hardcoded literal, or a jq expression — and shows the row's own compiled jq on
 * demand. A row whose key the update does not declare says the run is refused with it, and
 * can be removed. {@link AdapterMapping} composes one editor per row.
 */
import { type ReactNode, useState } from 'react';

import { Badge } from '../components/badge';
import { Field } from '../components/field';
import { CloseIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Button, ErrorState, Skeleton } from '../components/primitives';
import { Select } from '../components/select';
import { errorMessage } from '../errors';
import { retryOf } from '../retry-of';
import {
  type FieldRoot,
  type MappingRow,
  type MappingSource,
  readFieldPath,
  rowValueJq,
  typedFieldPath,
} from './adapter';
import { BindingJqField, type TemplateJqSuggestion } from './BindingJqField';
import type { BindingOpeningRead } from './opening-read';
import { withStoredOption } from './select-options';
import type { BindingSourceSchemas, SchemaFieldPath } from './types';

const ROOT_OPTIONS: readonly { value: FieldRoot; label: string }[] = [
  { value: 'output', label: 'Run output' },
  { value: 'input', label: 'Run input' },
];

const SOURCE_OPTIONS = [
  { value: 'field', label: 'Field' },
  { value: 'literal', label: 'Literal' },
  { value: 'jq', label: 'Jq' },
];

function fieldsFor(
  root: FieldRoot,
  sources: BindingSourceSchemas | undefined,
): readonly SchemaFieldPath[] {
  if (root === 'output') return sources?.output ?? [];
  return sources?.input ?? [];
}

/** The value control for one row's picked-field source: a Select where a schema is known, else a path input. */
function FieldSourceControl({
  root,
  path,
  onRootChange,
  onPathChange,
  fields,
  error,
  loading = false,
  reads = [],
}: {
  readonly root: FieldRoot;
  readonly path: readonly string[];
  readonly onRootChange: (root: FieldRoot) => void;
  readonly onPathChange: (path: readonly string[]) => void;
  readonly fields: readonly SchemaFieldPath[];
  readonly error: string | undefined;
  readonly loading?: boolean;
  readonly reads?: readonly BindingOpeningRead[] | undefined;
}): ReactNode {
  const failed = loading ? [] : reads.filter((read) => read.isLoadingError);
  const names = readFieldPath(path) ?? path;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)', flexWrap: 'wrap' }}>
        <Field label="Field root" hideLabel>
          <Select
            value={root}
            onValueChange={(next) => {
              onRootChange(next as FieldRoot);
            }}
            options={ROOT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          />
        </Field>
        {loading ? (
          <Skeleton height={32} width={220} />
        ) : fields.length > 0 ? (
          <Field label="Field" hideLabel error={error}>
            <Select
              value={JSON.stringify(names)}
              onValueChange={(next) => {
                onPathChange(JSON.parse(next) as string[]);
              }}
              options={withStoredOption(
                [
                  { value: JSON.stringify([]), label: '(whole value)' },
                  ...fields.map((field) => ({
                    value: JSON.stringify(field.path),
                    label: field.label,
                  })),
                ],
                JSON.stringify(names),
                names.join('.'),
              )}
            />
          </Field>
        ) : (
          <Field label="Field path" hideLabel error={error}>
            <TextInput
              placeholder="path.into.value"
              value={path.join('.')}
              onChange={(event) => {
                onPathChange(typedFieldPath(event.target.value));
              }}
            />
          </Field>
        )}
      </div>
      {failed[0] === undefined ? null : (
        <ErrorState
          message={`Could not load the fields to pick from: ${errorMessage(failed[0].error)}`}
          onRetry={retryOf(failed)}
        />
      )}
    </div>
  );
}

export function MappingRowEditor({
  row,
  onChange,
  onRemove,
  sources,
  suggestions,
}: {
  readonly row: MappingRow;
  readonly onChange: (row: MappingRow) => void;
  /** Given for a row whose key the update does not declare: takes the row out. */
  readonly onRemove?: (() => void) | undefined;
  readonly sources?: BindingSourceSchemas;
  readonly suggestions?: readonly TemplateJqSuggestion[];
}): ReactNode {
  const [showJq, setShowJq] = useState(false);
  const source = row.source;
  const preview = rowValueJq(source);

  const setSource = (next: MappingSource): void => {
    onChange({ ...row, source: next });
  };

  const changeKind = (kind: string): void => {
    if (kind === 'field') setSource({ kind: 'field', root: 'output', path: [] });
    else if (kind === 'literal') setSource({ kind: 'literal', json: '' });
    else setSource({ kind: 'jq', expr: '' });
  };

  return (
    <div
      data-testid={`adapter-row-${row.target}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-1)',
        padding: 'var(--tai-space-2)',
        border: '1px solid var(--tai-color-border)',
        borderRadius: 'var(--tai-radius-md)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--tai-space-2)',
          flexWrap: 'wrap',
        }}
      >
        <Badge variant="neutral">{row.target}</Badge>
        <Field label={`Source for ${row.target}`} hideLabel>
          <Select
            aria-label={`Source for ${row.target}`}
            value={source.kind}
            onValueChange={changeKind}
            options={SOURCE_OPTIONS}
          />
        </Field>
        {onRemove === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            aria-label={`Remove ${row.target}`}
            onClick={onRemove}
          >
            <CloseIcon aria-hidden="true" />
          </Button>
        )}
      </div>

      {onRemove === undefined ? null : (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          This template jq does not declare {row.target}, and a run whose adapter writes it is
          refused. Remove this row.
        </p>
      )}

      {source.kind === 'field' ? (
        <FieldSourceControl
          root={source.root}
          path={source.path}
          fields={fieldsFor(source.root, sources)}
          error={preview.ok ? undefined : preview.error}
          loading={sources?.loading}
          reads={sources?.reads}
          onRootChange={(nextRoot) => {
            setSource({ kind: 'field', root: nextRoot, path: [] });
          }}
          onPathChange={(nextPath) => {
            setSource({ kind: 'field', root: source.root, path: nextPath });
          }}
        />
      ) : source.kind === 'literal' ? (
        <Field
          label={`Literal for ${row.target}`}
          hideLabel
          error={preview.ok ? undefined : preview.error}
        >
          <TextInput
            aria-label={`Literal for ${row.target}`}
            placeholder='"a string", 42, true, or {"k":1}'
            value={source.json}
            onChange={(event) => {
              setSource({ kind: 'literal', json: event.target.value });
            }}
          />
        </Field>
      ) : (
        <BindingJqField
          label={`Jq for ${row.target}`}
          value={source.expr}
          onChange={(next) => {
            setSource({ kind: 'jq', expr: next });
          }}
          error={preview.ok ? undefined : preview.error}
          suggestions={suggestions}
        />
      )}

      <div>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={showJq}
          onClick={() => {
            setShowJq((open) => !open);
          }}
        >
          {showJq ? 'Hide jq' : 'Show jq'}
        </Button>
        {showJq ? (
          <pre
            data-testid={`adapter-row-jq-${row.target}`}
            style={{ margin: 0, fontFamily: 'var(--tai-font-mono)', whiteSpace: 'pre-wrap' }}
          >
            {preview.ok ? preview.jq : preview.error}
          </pre>
        ) : null}
      </div>
    </div>
  );
}
