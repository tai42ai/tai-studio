/**
 * The array field renderer. Each item is a nested {@link FieldNode}; edits map
 * the list to a new array (add appends a seeded item, remove drops the item).
 * Items carry a synthetic stable id, so an item's own field state (an upload in
 * flight, a draft) stays with it when an earlier item leaves. A value this field did
 * not emit (a reset, a reaction's list) carries no identity, so its items keep the ids
 * by position.
 *
 * `words` carries the field's own list words (a root field's only): `noItems` the
 * empty-list line, `itemLabel` each item's label (`{n}` the item's number), `removeItem`
 * each remove button, `addItem` the add button. A word not set draws the default
 * (`No items`, `Item {n}`, `Remove`, `Add item`). Each remove button's screen-reader name
 * is the drawn remove word followed by the drawn item label.
 */
import type { ReactNode } from 'react';
import { useRef } from 'react';

import { CloseIcon } from '../components/icons';
import { Button } from '../components/primitives';
import { useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { classifySchema } from './classify';
import { defaultValueForSchema } from './default-value';
import { FieldGroup } from './field-group';
import { FieldNode } from './field-node';
import { useKeyedCallbacks } from './keyed-callbacks';
import { useNewestRows } from './newest-value';
import { useSeedingAction } from './seeding-action';
import type { FieldWords, JsonSchema, SchemaFormErrors } from './types';

export function ArrayField({
  heading,
  description,
  error,
  items,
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
  items: JsonSchema;
  root: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  errors: SchemaFormErrors | undefined;
  idPrefix: string;
  words: FieldWords | undefined;
}): ReactNode {
  const removeWord = words?.removeItem ?? 'Remove';
  const itemLabel = (index: number): string =>
    (words?.itemLabel ?? 'Item {n}').split('{n}').join(String(index + 1));
  const list = listOf(value);
  const nextId = useRef(0);
  const newest = useNewestRows<readonly number[]>(value, onChange, (source, held) =>
    listOf(source).map((_, position) => held?.[position] ?? nextId.current++),
  );
  const rowIds = newest.rows;
  const focus = useFocusAfterRemove(rowIds);

  const add = useSeedingAction(items);
  const addItem = (): void => {
    const item = add.seed(() => newItemValue(items, root));
    if (!item.ok) return;
    const current = newest.read();
    newest.commit([...current.rows, nextId.current++], [...listOf(current.value), item.value]);
  };
  const removeItem = (id: number): void => {
    const current = newest.read();
    const at = current.rows.indexOf(id);
    focus.removed(at);
    newest.commit(
      current.rows.filter((row) => row !== id),
      listOf(current.value).filter((_, position) => position !== at),
    );
  };
  const setItem = (id: number, next: unknown): void => {
    const current = newest.read();
    const at = current.rows.indexOf(id);
    newest.commit(
      current.rows,
      listOf(current.value).map((item, position) => (position === at ? next : item)),
    );
  };
  const changeFor = useKeyedCallbacks<number, unknown>(setItem, rowIds);

  return (
    <FieldGroup
      heading={heading}
      description={description}
      error={add.failure ?? error}
      atRoot={false}
    >
      {list.length === 0 ? (
        <span className="tai-field-hint">{words?.noItems ?? 'No items'}</span>
      ) : null}
      {rowIds.map((id, index) => (
        <div key={id} className="tai-row">
          {/* The item takes the row's spare width; the Remove button keeps its own. */}
          <div style={{ flex: 1 }}>
            <FieldNode
              schema={items}
              root={root}
              value={list[index]}
              onChange={changeFor(id)}
              path={`${path}[${String(index)}]`}
              label={itemLabel(index)}
              required
              errors={errors}
              idPrefix={idPrefix}
            />
          </div>
          <Button
            ref={focus.removeRef(id)}
            type="button"
            variant="secondary"
            aria-label={`${removeWord} ${itemLabel(index)}`}
            onClick={() => {
              removeItem(id);
            }}
          >
            <CloseIcon />
            {removeWord}
          </Button>
        </div>
      ))}
      <div>
        <Button ref={focus.addRef} type="button" variant="secondary" onClick={addItem}>
          {words?.addItem ?? 'Add item'}
        </Button>
      </div>
    </FieldGroup>
  );
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function newItemValue(schema: JsonSchema, root: JsonSchema): unknown {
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
