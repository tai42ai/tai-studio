import { Fragment, type ReactNode, type Ref } from 'react';

import { Button } from '../components/primitives';
import type { ListRows } from '../schema-form/list-rows';

/** What one row of a {@link BindingRowList} is drawn with. */
export interface BindingRow<T> {
  readonly item: T;
  /** The row's place, from 0. */
  readonly index: number;
  readonly onChange: (item: T) => void;
  readonly onRemove: () => void;
  readonly removeRef: Ref<HTMLButtonElement>;
}

/** The rows of one of the binding's lists, over the button that adds one. */
export function BindingRowList<T>({
  list: { rows, set, remove, addRef, removeRef },
  addLabel,
  onAdd,
  renderRow,
}: {
  readonly list: ListRows<T>;
  readonly addLabel: string;
  readonly onAdd: () => void;
  /** The row's element; the list keys it. */
  readonly renderRow: (row: BindingRow<T>) => ReactNode;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      {rows.map(({ id, item }, index) => (
        <Fragment key={id}>
          {renderRow({
            item,
            index,
            onChange: (next) => {
              set(id, next);
            },
            onRemove: () => {
              remove(id);
            },
            removeRef: removeRef(id),
          })}
        </Fragment>
      ))}
      <div>
        <Button ref={addRef} type="button" variant="ghost" onClick={onAdd}>
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
