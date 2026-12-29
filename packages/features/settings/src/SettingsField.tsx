/**
 * One settings-class field, typed by its schema descriptor: a nested-group reference
 * (read-only), a secret RevealInput, a boolean checkbox, a numeric input, or a text
 * input. A pending edit (keyed by env var) overrides the reported value.
 *
 * A field the deployment's own environment sets is locked: its control shows the
 * reported value read-only beside a "Set by the deployment" badge that describes it
 * (`aria-describedby`), and it never reports an edit, so it never enters the pending
 * map a save posts.
 *
 * A field whose value a thing may set for itself (`own_of`) says so on a line after its
 * description, part of the control's accessible description.
 */
import { Checkbox, Field, NumberInput, RevealInput, TextInput } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, useId } from 'react';

import { DeploymentSetBadge } from './deployment-lock';
import {
  isDeploymentSet,
  isNestedRef,
  labelOf,
  placeholderOf,
  type SettingsFieldModel,
  toBool,
  toText,
} from './settings-field';

const fieldStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-2)',
};

const fieldLabelStyle: CSSProperties = {
  fontSize: 'var(--tai-text-sm)',
  fontWeight: 600,
  color: 'var(--tai-color-text)',
};

const descriptionStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
};

const nestedRefStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
  fontStyle: 'italic',
};

// The field stacks its parts in a column; the lock badge keeps its own width.
const lockStyle: CSSProperties = { alignSelf: 'flex-start' };

// On its own line, so a description without a closing period does not run into it.
const ownNoteStyle: CSSProperties = { display: 'block' };

/** The field's description, then the note naming the thing that may set its own value. */
function descriptionOf(field: SettingsFieldModel, ownNoteId: string): ReactNode {
  if (field.own_of === null) return field.description ?? undefined;
  return (
    <>
      {field.description}
      <span id={ownNoteId} style={ownNoteStyle}>
        Each {field.own_of} may set its own.
      </span>
    </>
  );
}

export function SettingsField({
  field,
  pending,
  readOnly,
  onChange,
}: {
  readonly field: SettingsFieldModel;
  readonly pending: Record<string, string>;
  readonly readOnly: boolean;
  readonly onChange: (envVar: string, value: string) => void;
}): ReactNode {
  const fieldId = useId();
  const lockId = `${fieldId}-deployment-lock`;
  const ownNoteId = `${fieldId}-own-note`;
  if (isNestedRef(field)) {
    return (
      <div style={fieldStyle}>
        <span style={fieldLabelStyle}>{field.name}</span>
        <p style={nestedRefStyle} data-testid={`settings-nested-${field.name}`}>
          Configured under the “{field.nested_group}” group below.
        </p>
      </div>
    );
  }

  const label = labelOf(field);
  const description = descriptionOf(field, ownNoteId);
  const placeholder = placeholderOf(field);
  const locked = isDeploymentSet(field);
  const disabled = readOnly || locked;
  const current = locked ? toText(field.value) : (pending[field.env_var] ?? toText(field.value));
  const edit = (value: string): void => {
    if (!locked) onChange(field.env_var, value);
  };
  const describedBy = locked ? lockId : undefined;
  const lockBadge = locked ? (
    <div style={lockStyle}>
      <DeploymentSetBadge id={lockId} />
    </div>
  ) : null;

  if (field.secret) {
    return (
      <Field label={label} description={description}>
        <RevealInput
          idPrefix={`settings-secret-${field.env_var}`}
          value={current}
          placeholder={placeholder}
          readOnly={disabled}
          aria-describedby={describedBy}
          onChange={edit}
        />
        {lockBadge}
      </Field>
    );
  }

  if (field.type === 'boolean') {
    const checked =
      !locked && field.env_var in pending ? pending[field.env_var] === 'true' : toBool(field.value);
    // A checkbox stands outside a Field, so it names the note itself.
    const checkboxDescribedBy =
      field.own_of === null ? describedBy : [describedBy, ownNoteId].filter(Boolean).join(' ');
    return (
      <div style={fieldStyle}>
        <Checkbox
          label={label}
          checked={checked}
          disabled={disabled}
          aria-describedby={checkboxDescribedBy}
          onCheckedChange={(next) => {
            edit(next ? 'true' : 'false');
          }}
        />
        {lockBadge}
        {description !== undefined ? <p style={descriptionStyle}>{description}</p> : null}
      </div>
    );
  }

  if (field.type === 'integer' || field.type === 'number') {
    return (
      <Field label={label} description={description}>
        <NumberInput
          value={current}
          placeholder={placeholder}
          disabled={disabled}
          aria-describedby={describedBy}
          autoComplete="off"
          onChange={(event) => {
            edit(event.target.value);
          }}
        />
        {lockBadge}
      </Field>
    );
  }

  return (
    <Field label={label} description={description}>
      <TextInput
        value={current}
        placeholder={placeholder}
        disabled={disabled}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          edit(event.target.value);
        }}
      />
      {lockBadge}
    </Field>
  );
}
