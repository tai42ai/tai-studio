/**
 * The render-parameters UI for `TemplatedTextField`: the add/remove editor
 * (`KwargsEditor`) for editable values, and the read-only listing
 * (`ReadOnlyKwargs`) shown beside a read-only stored id.
 */
import { type ReactNode, useContext, useId, useState } from 'react';

import { FormErrorWordsContext } from '../schema-form/context';
import { CloseIcon } from './icons';
import { TextInput } from './inputs';
import { KEY_VALUE_HINT, type KeyValueRow, keyValueRowFault } from './key-value-rows';
import { Button } from './primitives';

/** The add/remove kwargs editor, revealed on demand and open when kwargs already exist. */
export function KwargsEditor({
  label,
  rows,
  omission: groupOmission,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly rows: readonly KeyValueRow[];
  /** Why the parameters are left out as a whole, said beneath them. */
  readonly omission: string | undefined;
  readonly disabled: boolean;
  readonly onChange: (rows: KeyValueRow[]) => void;
}): ReactNode {
  const errorWords = useContext(FormErrorWordsContext);
  const [open, setOpen] = useState(rows.length > 0);
  const groupLabel = `${label} render parameters`;
  const idPrefix = useId();
  const hintId = `${idPrefix}-hint`;
  const groupOmissionId = `${idPrefix}-group`;

  if (!open) {
    // Wrapped so the ghost button keeps its content width and stays left-aligned
    // in the field's column, marking it as this field's own disclosure rather than
    // a full-width control floating between two fields.
    return (
      <div>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            onChange([...rows, { key: '', value: '' }]);
          }}
        >
          Add render parameters
        </Button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={groupLabel}
      aria-describedby={groupOmission !== undefined ? `${hintId} ${groupOmissionId}` : hintId}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}
    >
      <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text-muted)' }}>
        Render parameters
      </span>
      <p id={hintId} className="tai-field-hint" style={{ margin: 0 }}>
        {KEY_VALUE_HINT}
      </p>
      {rows.map((row, index) => {
        const fault = keyValueRowFault(rows, index);
        const omission = fault === undefined ? undefined : errorWords.parameter_unused(fault);
        const omissionId = `${idPrefix}-${String(index)}`;
        return (
          <div key={index}>
            <div style={{ display: 'flex', gap: 'var(--tai-space-2)', alignItems: 'center' }}>
              <TextInput
                aria-label={`${groupLabel} key ${String(index + 1)}`}
                aria-invalid={omission !== undefined || undefined}
                aria-describedby={omission !== undefined ? omissionId : undefined}
                placeholder="name"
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
                aria-label={`${groupLabel} value ${String(index + 1)}`}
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
                variant="ghost"
                aria-label={`Remove ${groupLabel} ${String(index + 1)}`}
                disabled={disabled}
                onClick={() => {
                  onChange(rows.filter((_, position) => position !== index));
                }}
              >
                <CloseIcon aria-hidden="true" />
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
      {groupOmission !== undefined ? (
        <p id={groupOmissionId} role="alert" className="tai-field-error" style={{ margin: 0 }}>
          {groupOmission}
        </p>
      ) : null}
      <div>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            onChange([...rows, { key: '', value: '' }]);
          }}
        >
          Add parameter
        </Button>
      </div>
    </div>
  );
}

/**
 * The render parameters of a read-only stored value, as read-only text — the
 * values in normal weight, NOT the muted disabled inputs a reader could mistake
 * for empty placeholders. Renders nothing when there are no kwargs.
 */
export function ReadOnlyKwargs({
  label,
  rows,
}: {
  readonly label: string;
  readonly rows: readonly KeyValueRow[];
}): ReactNode {
  if (rows.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={`${label} render parameters`}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}
    >
      <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text-muted)' }}>
        Render parameters
      </span>
      {rows.map((row) => (
        <div key={row.key} style={{ fontFamily: 'var(--tai-font-mono)', wordBreak: 'break-all' }}>
          <code>{row.key}</code>
          <span style={{ color: 'var(--tai-color-text-muted)' }}>: </span>
          <code>{row.value}</code>
        </div>
      ))}
    </div>
  );
}
