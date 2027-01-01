/**
 * The array field renderer. Each item is drawn with `node`; edits map the list to a new
 * array (add appends a seeded item, remove drops the item).
 * One that may be left unset offers "Not set" above its rows, apart from the empty list.
 * An item's own field state (an upload in flight, a draft) stays with it when an earlier
 * item leaves.
 *
 * `words` carries the field's own list words (a root field's only): `noItems` the
 * empty-list line, `itemLabel` each item's label (`{n}` the item's number), `removeItem`
 * each remove button, `addItem` the add button. A word not set draws the default
 * (`No items`, `Item {n}`, `Remove`, `Add item`); a list held with no item says the form's
 * `emptyListWord` first. Each remove button's screen-reader name
 * is the drawn remove word followed by the drawn item label.
 */
import type { ReactNode } from 'react';
import { useContext } from 'react';

import { CloseIcon } from '../components/icons';
import { Button } from '../components/primitives';
import { EmptyListWordContext } from './context';
import { newRowValueForSchema } from './default-value';
import { FieldGroup } from './field-group';
import type { FieldNodeComponent } from './field-node';
import { useKeyedCallbacks } from './keyed-callbacks';
import { useListRows } from './list-rows';
import { isNotSet, NotSetCheckbox } from './not-set';
import { useSeedingAction } from './seeding-action';
import type { FieldWords, JsonSchema, SchemaFormErrors } from './types';

export function ArrayField({
  node: FieldNode,
  heading,
  description,
  error,
  items,
  mayBeUnset,
  root,
  value,
  onChange,
  path,
  errors,
  idPrefix,
  words,
}: {
  node: FieldNodeComponent;
  heading: string;
  description: string | undefined;
  error: string | undefined;
  items: JsonSchema;
  mayBeUnset: boolean;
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
  const emptyListWord = useContext(EmptyListWordContext);
  const noItems =
    (Array.isArray(value) ? emptyListWord : undefined) ?? words?.noItems ?? 'No items';
  const {
    rows,
    add: addRow,
    set,
    remove,
    addRef,
    removeRef,
  } = useListRows<unknown>(list, onChange);

  const add = useSeedingAction(items);
  const addItem = (): void => {
    const item = add.seed(() => newRowValueForSchema(items, root));
    if (item.ok) addRow(item.value);
  };
  const changeFor = useKeyedCallbacks<number, unknown>(
    set,
    rows.map((row) => row.id),
  );

  return (
    <FieldGroup
      heading={heading}
      description={description}
      error={add.failure ?? error}
      atRoot={false}
    >
      {mayBeUnset ? <NotSetCheckbox value={value} empty={[]} onChange={onChange} /> : null}
      {list.length === 0 && !(mayBeUnset && isNotSet(value)) ? (
        <span className="tai-field-hint">{noItems}</span>
      ) : null}
      {rows.map(({ id, item }, index) => (
        <div key={id} className="tai-row">
          {/* The item takes the row's spare width; the Remove button keeps its own,
              level with the foot of the item. */}
          <div style={{ flex: 1 }}>
            <FieldNode
              schema={items}
              root={root}
              value={item}
              onChange={changeFor(id)}
              path={`${path}[${String(index)}]`}
              label={itemLabel(index)}
              labelOverTitle
              required
              errors={errors}
              idPrefix={idPrefix}
            />
          </div>
          <Button
            ref={removeRef(id)}
            type="button"
            variant="secondary"
            style={{ alignSelf: 'flex-end' }}
            aria-label={`${removeWord} ${itemLabel(index)}`}
            onClick={() => {
              remove(id);
            }}
          >
            <CloseIcon />
            {removeWord}
          </Button>
        </div>
      ))}
      <div>
        <Button ref={addRef} type="button" variant="secondary" onClick={addItem}>
          {words?.addItem ?? 'Add item'}
        </Button>
      </div>
    </FieldGroup>
  );
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}
