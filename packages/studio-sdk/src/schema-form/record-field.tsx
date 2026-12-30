/**
 * The record (string-keyed map) field renderer. Each entry is a key input plus a
 * value editor built from the map's value schema; add appends a blank-key entry,
 * remove drops one by row. Rows carry a synthetic stable id — not their key — so
 * an entry keeps its identity (and focus) while its key is being typed, and so a
 * transiently blank or duplicate key never remounts a row or clobbers another. In a
 * value another owner set, an entry keeps the id of the row that held its key.
 *
 * The emitted value is a plain object of the VALID entries. A blank key and a
 * duplicate key are held in local row state and surfaced (never emitted, never
 * silently merged): the map cannot represent two entries under one key, so the
 * later duplicate is withheld and flagged rather than overwriting the first.
 */
import type { ReactNode } from 'react';
import { useContext, useRef } from 'react';

import { Field } from '../components/field';
import { CloseIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Button } from '../components/primitives';
import { isRecord, ownValue } from '../guards';
import { useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { classifySchema } from './classify';
import { RecordEntryRendererContext } from './context';
import { defaultValueForSchema } from './default-value';
import { FieldGroup } from './field-group';
import { FieldNode } from './field-node';
import { useKeyedCallbacks } from './keyed-callbacks';
import { useNewestRows } from './newest-value';
import { useSeedingAction } from './seeding-action';
import type { JsonSchema, SchemaFormErrors } from './types';

interface Row {
  readonly id: number;
  readonly key: string;
  readonly value: unknown;
}

/** The valid map plus the row ids the two structural key faults land on. */
interface Analysis {
  readonly value: Record<string, unknown>;
  readonly blankRowIds: ReadonlySet<number>;
  readonly duplicateRowIds: ReadonlySet<number>;
}

function analyzeRows(rows: readonly Row[]): Analysis {
  const entries: [string, unknown][] = [];
  const seen = new Set<string>();
  const blankRowIds = new Set<number>();
  const duplicateRowIds = new Set<number>();
  for (const row of rows) {
    if (row.key.trim() === '') {
      blankRowIds.add(row.id);
      continue;
    }
    if (seen.has(row.key)) {
      duplicateRowIds.add(row.id);
      continue;
    }
    seen.add(row.key);
    entries.push([row.key, row.value]);
  }
  // Built from entries so every typed key, `__proto__` included, lands as an own key.
  const value = Object.fromEntries(entries);
  return { value, blankRowIds, duplicateRowIds };
}

/** A row the map holds draws the map's own entry; one it cannot hold has only the row's. */
function drawnRows(
  rows: readonly Row[],
  map: unknown,
  { blankRowIds, duplicateRowIds }: Analysis,
): Row[] {
  const held = isRecord(map) ? map : undefined;
  return rows.map((row) =>
    blankRowIds.has(row.id) || duplicateRowIds.has(row.id)
      ? row
      : { ...row, value: ownValue(held, row.key) },
  );
}

export function RecordField({
  heading,
  description,
  error,
  values,
  keyExample,
  root,
  value,
  onChange,
  path,
  errors,
  idPrefix,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  values: JsonSchema;
  /** An example key, shown as the placeholder of an empty key input. */
  keyExample?: string | undefined;
  root: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  errors: SchemaFormErrors | undefined;
  idPrefix: string;
}): ReactNode {
  const nextId = useRef(0);
  const rowsFromValue = (source: unknown, held: readonly Row[] | undefined): Row[] =>
    isRecord(source)
      ? Object.entries(source).map(([key, entryValue]) => ({
          id: held?.find((row) => row.key === key)?.id ?? nextId.current++,
          key,
          value: entryValue,
        }))
      : [];

  const newest = useNewestRows(value, onChange, rowsFromValue);
  const rows = newest.rows;

  const renderEntry = useContext(RecordEntryRendererContext);

  const commit = (nextRows: Row[]): void => {
    newest.commit(nextRows, analyzeRows(nextRows).value);
  };
  const setKey = (id: number, key: string): void => {
    commit(newest.read().rows.map((row) => (row.id === id ? { ...row, key } : row)));
  };
  const setValue = (id: number, next: unknown): void => {
    commit(newest.read().rows.map((row) => (row.id === id ? { ...row, value: next } : row)));
  };
  const valueChangeFor = useKeyedCallbacks<number, unknown>(
    setValue,
    rows.map((row) => row.id),
  );
  const add = useSeedingAction(values);
  const addRow = (): void => {
    const entry = add.seed(() => newEntryValue(values, root));
    if (entry.ok)
      commit([...newest.read().rows, { id: nextId.current++, key: '', value: entry.value }]);
  };
  const focus = useFocusAfterRemove(rows.map((row) => row.id));
  const removeRow = (id: number): void => {
    const current = newest.read().rows;
    focus.removed(current.findIndex((row) => row.id === id));
    commit(current.filter((row) => row.id !== id));
  };

  const analysis = analyzeRows(rows);
  const { blankRowIds, duplicateRowIds } = analysis;
  const summary = keyFaultSummary(blankRowIds.size, duplicateRowIds.size);

  return (
    <FieldGroup
      heading={heading}
      description={description}
      error={add.failure ?? error}
      atRoot={false}
    >
      {rows.length === 0 ? <span className="tai-field-hint">No entries</span> : null}
      {summary !== undefined ? (
        <span role="alert" className="tai-field-error">
          {summary}
        </span>
      ) : null}
      {drawnRows(rows, value, analysis).map((row, index) => {
        const position = index + 1;
        const keyFault = rowKeyFault(row.id, blankRowIds, duplicateRowIds);
        const entryPath = path === '' ? row.key : `${path}.${row.key}`;
        const defaultField = (
          <FieldNode
            schema={values}
            root={root}
            value={row.value}
            onChange={valueChangeFor(row.id)}
            path={entryPath}
            label={undefined}
            required
            errors={errors}
            idPrefix={idPrefix}
          />
        );
        return (
          <div
            // The synthetic id keys the row (see the module note): keying by the
            // editable key or by index would remount the row as its key is typed.
            key={row.id}
            className="tai-row"
          >
            <Field label={`Key ${String(position)}`} error={keyFault}>
              <TextInput
                value={row.key}
                placeholder={keyExample}
                onChange={(event) => {
                  setKey(row.id, event.target.value);
                }}
              />
            </Field>
            <div style={{ flex: 1 }}>
              {renderEntry === undefined
                ? defaultField
                : renderEntry({
                    keyName: row.key,
                    duplicateKey: duplicateRowIds.has(row.id),
                    path: entryPath,
                    mapPath: path,
                    valueSchema: values,
                    value: row.value,
                    onChange: valueChangeFor(row.id),
                    defaultField,
                  })}
            </div>
            <Button
              ref={focus.removeRef(row.id)}
              type="button"
              variant="secondary"
              aria-label={`Remove entry ${String(position)}`}
              onClick={() => {
                removeRow(row.id);
              }}
            >
              <CloseIcon />
              Remove
            </Button>
          </div>
        );
      })}
      <div>
        <Button ref={focus.addRef} type="button" variant="secondary" onClick={addRow}>
          Add entry
        </Button>
      </div>
    </FieldGroup>
  );
}

/** The inline key error for one row, or `undefined` when its key is fine. */
function rowKeyFault(
  id: number,
  blankRowIds: ReadonlySet<number>,
  duplicateRowIds: ReadonlySet<number>,
): string | undefined {
  if (blankRowIds.has(id)) return 'Key is required';
  if (duplicateRowIds.has(id)) return 'Duplicate key';
  return undefined;
}

/** A one-line summary of the map's key faults, or `undefined` when there are none. */
function keyFaultSummary(blankCount: number, duplicateCount: number): string | undefined {
  const parts: string[] = [];
  if (blankCount > 0) parts.push(`${String(blankCount)} entry with a blank key`);
  if (duplicateCount > 0) parts.push(`${String(duplicateCount)} entry with a duplicate key`);
  if (parts.length === 0) return undefined;
  return `${parts.join(' and ')} (not saved until fixed)`;
}

function newEntryValue(schema: JsonSchema, root: JsonSchema): unknown {
  const seeded = defaultValueForSchema(schema, root);
  if (seeded !== undefined) return seeded;
  const classified = classifySchema(schema, root);
  switch (classified.model.kind) {
    case 'string':
      return '';
    case 'boolean':
      return false;
    default:
      return undefined;
  }
}
