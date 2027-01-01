import type { CSSProperties, ReactNode } from 'react';

import { TextInput } from './inputs';
import type { KeyValueRow } from './key-value-rows';

export interface KeyValueRowListProps {
  readonly rows: readonly KeyValueRow[];
  /** The accessible name of the group of rows, which each input's name opens with. */
  readonly groupLabel: string;
  readonly keyPlaceholder: string;
  /** The id of the text that describes each row's inputs. */
  readonly describedBy?: string;
  /** Why the row at a place is left out, said beneath it; `undefined` for a row that is used. */
  readonly omissionAt: (index: number) => string | undefined;
  /** What the id of each row's omission opens with. */
  readonly idPrefix: string;
  readonly rowStyle?: CSSProperties;
  readonly disabled: boolean;
  readonly onChange: (rows: KeyValueRow[]) => void;
  /** The button that removes the row at a place by calling `remove`. */
  readonly removeButton: (index: number, remove: () => void) => ReactNode;
}

interface KeyValueRowFieldsProps extends Pick<
  KeyValueRowListProps,
  'groupLabel' | 'keyPlaceholder' | 'describedBy' | 'disabled'
> {
  readonly row: KeyValueRow;
  /** The row's place in the editor, from 0. */
  readonly index: number;
  /** Why the row is left out, said beneath it. */
  readonly omission: string | undefined;
  /** The id the omission takes. */
  readonly omissionId: string;
  readonly onChange: (row: KeyValueRow) => void;
  /** The button that removes the row. */
  readonly removeButton: ReactNode;
}

/** One row of an add/remove key/value editor: its key, its value and its remove button. */
function KeyValueRowFields({
  row,
  index,
  groupLabel,
  keyPlaceholder,
  describedBy,
  omission,
  omissionId,
  disabled,
  onChange,
  removeButton,
}: KeyValueRowFieldsProps): ReactNode {
  const keyDescribedBy = [describedBy, omission === undefined ? undefined : omissionId]
    .filter((id) => id !== undefined)
    .join(' ');
  const place = String(index + 1);
  return (
    <>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)', alignItems: 'center' }}>
        <TextInput
          aria-label={`${groupLabel} key ${place}`}
          aria-invalid={omission !== undefined || undefined}
          aria-describedby={keyDescribedBy === '' ? undefined : keyDescribedBy}
          placeholder={keyPlaceholder}
          value={row.key}
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => {
            onChange({ ...row, key: event.target.value });
          }}
        />
        <TextInput
          aria-label={`${groupLabel} value ${place}`}
          aria-describedby={describedBy}
          placeholder="value"
          value={row.value}
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => {
            onChange({ ...row, value: event.target.value });
          }}
        />
        {removeButton}
      </div>
      {omission === undefined ? null : (
        <p id={omissionId} role="alert" className="tai-field-error" style={{ margin: 0 }}>
          {omission}
        </p>
      )}
    </>
  );
}

/** The rows of an add/remove key/value editor, each with its remove button. */
export function KeyValueRowList({
  rows,
  omissionAt,
  idPrefix,
  rowStyle,
  onChange,
  removeButton,
  ...shared
}: KeyValueRowListProps): ReactNode {
  return rows.map((row, index) => (
    <div key={index} style={rowStyle}>
      <KeyValueRowFields
        {...shared}
        row={row}
        index={index}
        omission={omissionAt(index)}
        omissionId={`${idPrefix}-${String(index)}`}
        onChange={(edited) => {
          onChange(rows.map((each, position) => (position === index ? edited : each)));
        }}
        removeButton={removeButton(index, () => {
          onChange(rows.filter((_, position) => position !== index));
        })}
      />
    </div>
  ));
}
