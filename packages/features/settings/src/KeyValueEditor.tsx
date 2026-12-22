/**
 * An add/remove key/value editor whose rows collapse into an object through
 * `keyValueRowsToObject`; a row left out of it says why. An optional one-line `description`
 * sits under the label and describes every row input and the add button.
 */
import { Button, type KeyValueRow, keyValueRowOmission, TextInput } from '@tai42/studio-sdk';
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

const rowStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--tai-space-2)',
  alignItems: 'center',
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
      {rows.map((row, index) => {
        const omission = keyValueRowOmission(rows, index, 'Value');
        const omissionId = `${descriptionId}-${String(index)}`;
        const keyDescribedBy = [describedBy, omission === undefined ? undefined : omissionId]
          .filter((id) => id !== undefined)
          .join(' ');
        return (
          <div key={index} style={{ marginBottom: 'var(--tai-space-2)' }}>
            <div style={rowStyle}>
              <TextInput
                aria-label={`${label} key ${String(index + 1)}`}
                aria-describedby={keyDescribedBy === '' ? undefined : keyDescribedBy}
                aria-invalid={omission !== undefined || undefined}
                placeholder="key"
                value={row.key}
                autoComplete="off"
                disabled={disabled}
                onChange={(event) => {
                  const next = [...rows];
                  next[index] = { ...row, key: event.target.value };
                  onChange(next);
                }}
              />
              <TextInput
                aria-label={`${label} value ${String(index + 1)}`}
                aria-describedby={describedBy}
                placeholder="value"
                value={row.value}
                autoComplete="off"
                disabled={disabled}
                onChange={(event) => {
                  const next = [...rows];
                  next[index] = { ...row, value: event.target.value };
                  onChange(next);
                }}
              />
              <Button
                type="button"
                style={removeStyle}
                aria-label={`Remove ${label} row ${String(index + 1)}`}
                disabled={disabled}
                onClick={() => {
                  onChange(rows.filter((_, i) => i !== index));
                }}
              >
                Remove
              </Button>
            </div>
            {omission !== undefined ? (
              <p id={omissionId} role="alert" className="tai-field-error" style={{ margin: 0 }}>
                {omission}
              </p>
            ) : null}
          </div>
        );
      })}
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
