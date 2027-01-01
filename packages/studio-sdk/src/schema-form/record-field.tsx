/**
 * The record (string-keyed map) field renderer. Each entry is a key input plus a
 * value editor built from the map's value schema; add appends a blank-key entry,
 * remove drops one by row. Rows carry a synthetic stable id — not their key — so
 * an entry keeps its identity (and focus) while its key is being typed, and so a
 * transiently blank or duplicate key never remounts a row or clobbers another. A map that may
 * be left unset offers "Not set" above its rows, apart from the empty map.
 *
 * The emitted value is a plain object of the VALID entries. A blank key and a
 * duplicate key are held in local row state and surfaced (never emitted, never
 * silently merged): the map cannot represent two entries under one key, so the
 * later duplicate is withheld and flagged rather than overwriting the first.
 *
 * `words` carries the field's own words (a root field's only): `keyLabel` what a key is,
 * `addEntry` the add button. A word not set draws the default (`Key {n}`, `Add entry`).
 */
import type { ReactNode } from 'react';
import { useContext } from 'react';

import { Field } from '../components/field';
import { CloseIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Button } from '../components/primitives';
import { classifySchema } from './classify';
import { FormErrorWordsContext, RecordEntryRendererContext } from './context';
import { defaultValueForSchema } from './default-value';
import type { FormErrorWords } from './error-words';
import { FieldGroup } from './field-group';
import { FieldNode } from './field-node';
import { useKeyedCallbacks } from './keyed-callbacks';
import { type MapRows, useMapRows } from './map-rows';
import { isNotSet, NotSetCheckbox } from './not-set';
import { useSeedingAction } from './seeding-action';
import type { FieldWords, JsonSchema, SchemaFormErrors } from './types';

export function RecordField({
  heading,
  description,
  error,
  values,
  keyExample,
  mayBeUnset,
  root,
  value,
  onChange,
  path,
  errors,
  idPrefix,
  words,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  values: JsonSchema;
  /** An example key, shown as the placeholder of an empty key input. */
  keyExample?: string | undefined;
  mayBeUnset: boolean;
  root: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  errors: SchemaFormErrors | undefined;
  idPrefix: string;
  words?: FieldWords | undefined;
}): ReactNode {
  const mapRows = useMapRows(value, onChange);
  const { rows, blankRowIds, duplicateRowIds } = mapRows;

  const errorWords = useContext(FormErrorWordsContext);
  const renderEntry = useContext(RecordEntryRendererContext);

  const valueChangeFor = useKeyedCallbacks<number, unknown>(
    mapRows.setValue,
    rows.map((row) => row.id),
  );
  const add = useSeedingAction(values);
  const addRow = (): void => {
    const entry = add.seed(() => newEntryValue(values, root));
    if (entry.ok) mapRows.add(entry.value);
  };
  const key = words?.keyLabel;
  const unsaved = { key, blank: blankRowIds.size, duplicate: duplicateRowIds.size };
  const summary =
    unsaved.blank + unsaved.duplicate > 0 ? errorWords.unsaved_keys(unsaved) : undefined;

  return (
    <FieldGroup
      heading={heading}
      description={description}
      error={add.failure ?? error}
      atRoot={false}
    >
      {mayBeUnset ? <NotSetCheckbox value={value} empty={{}} onChange={onChange} /> : null}
      {rows.length === 0 && !(mayBeUnset && isNotSet(value)) ? (
        <span className="tai-field-hint">No entries</span>
      ) : null}
      {summary !== undefined ? (
        <span role="alert" className="tai-field-error">
          {summary}
        </span>
      ) : null}
      {rows.map((row, index) => {
        const position = index + 1;
        const keyFault = rowKeyFault(row.id, mapRows, key, errorWords);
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
            // The key's label and the value's stand level, however tall either is.
            className="tai-row"
            style={{ alignItems: 'flex-start' }}
          >
            <Field label={words?.keyLabel ?? `Key ${String(position)}`} error={keyFault}>
              <TextInput
                value={row.key}
                placeholder={keyExample}
                onChange={(event) => {
                  mapRows.setKey(row.id, event.target.value);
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
              ref={mapRows.removeRef(row.id)}
              type="button"
              variant="secondary"
              style={{ alignSelf: 'flex-end' }}
              aria-label={`Remove entry ${String(position)}`}
              onClick={() => {
                mapRows.remove(row.id);
              }}
            >
              <CloseIcon />
              Remove
            </Button>
          </div>
        );
      })}
      <div>
        <Button ref={mapRows.addRef} type="button" variant="secondary" onClick={addRow}>
          {words?.addEntry ?? 'Add entry'}
        </Button>
      </div>
    </FieldGroup>
  );
}

/** The inline key error for one row, or `undefined` when its key is fine. */
function rowKeyFault(
  id: number,
  { blankRowIds, duplicateRowIds }: Pick<MapRows, 'blankRowIds' | 'duplicateRowIds'>,
  key: string | undefined,
  errorWords: FormErrorWords,
): string | undefined {
  if (blankRowIds.has(id)) return errorWords.blank_key({ key });
  if (duplicateRowIds.has(id)) return errorWords.duplicate_key({ key });
  return undefined;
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
