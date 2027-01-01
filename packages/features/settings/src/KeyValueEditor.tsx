/**
 * An add/remove key/value editor whose rows collapse into an object through
 * `keyValueRowsToObject`; a row left out of it says why. An optional one-line `description`
 * sits under the label and describes every row input and the add button.
 */
import { Button, type KeyValueRow, KeyValueRowList, keyValueRowOmission } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useId } from 'react';

const fieldLabelStyle: CSSProperties = {
  fontSize: 'var(--tai-text-sm)',
  fontWeight: 600,
  color: 'var(--tai-color-text)',
  display: 'block',
  marginBottom: 'var(--tai-space-1)',
};

const hintStyle: CSSProperties = {
  margin: '0 0 var(--tai-space-1)',
};

// The inputs give way, so the button's word stays on one line.
const removeStyle: CSSProperties = { flexShrink: 0 };

export function KeyValueEditor({
  label,
  description,
  rows,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly description?: string;
  readonly rows: readonly KeyValueRow[];
  readonly disabled: boolean;
  readonly onChange: (rows: KeyValueRow[]) => void;
}): ReactNode {
  const descriptionId = useId();
  const describedBy = description === undefined ? undefined : descriptionId;
  return (
    <div>
      <span style={fieldLabelStyle}>{label}</span>
      {description === undefined ? null : (
        <p id={descriptionId} className="tai-field-hint" style={hintStyle}>
          {description}
        </p>
      )}
      <KeyValueRowList
        rows={rows}
        groupLabel={label}
        keyPlaceholder="key"
        describedBy={describedBy}
        omissionAt={(index) => keyValueRowOmission(rows, index, 'Value')}
        idPrefix={descriptionId}
        rowStyle={{ marginBottom: 'var(--tai-space-2)' }}
        disabled={disabled}
        onChange={onChange}
        removeButton={(index, remove) => (
          <Button
            type="button"
            style={removeStyle}
            aria-label={`Remove ${label} row ${String(index + 1)}`}
            disabled={disabled}
            onClick={remove}
          >
            Remove
          </Button>
        )}
      />
      <Button
        type="button"
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => {
          onChange([...rows, { key: '', value: '' }]);
        }}
      >
        {`Add ${label} row`}
      </Button>
    </div>
  );
}
