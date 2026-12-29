/**
 * The templates of one attached state as a checklist: those attached to it, and on the
 * reader's own state the ones a save may attach (attach-on-use — a not-yet-attached pick
 * says it is attached on save).
 */
import type { ReactNode } from 'react';

import { Checkbox } from '../components/checkbox';
import { Field } from '../components/field';
import type { BindingStateAttachments, BindingTemplateOption } from './types';

const ATTACH_ON_USE_HINT = 'This template will be attached to the state when you save.';

export interface AttachTemplatesFieldProps {
  /** The template names the binding checks. */
  readonly checked: readonly string[];
  /** Whether the state is the reader's own: a save attaches a template on no other. */
  readonly owned: boolean;
  /** Absent when the door read no attachments for this state: no hint is shown. */
  readonly attachments: BindingStateAttachments | undefined;
  readonly templatesCatalog: readonly BindingTemplateOption[];
  readonly onToggle: (name: string, checked: boolean) => void;
}

export function AttachTemplatesField({
  checked,
  owned,
  attachments,
  templatesCatalog,
  onToggle,
}: AttachTemplatesFieldProps): ReactNode {
  const attached =
    attachments?.status === 'ready'
      ? attachments.templates.map((template) => template.name)
      : undefined;
  const toAttach = owned ? templatesCatalog.map((template) => template.name) : [];
  // A checked template is listed while the attachments are unread too.
  const names = [...new Set([...toAttach, ...(attached ?? []), ...checked])];
  const read = attachments?.status !== 'loading' && attachments?.status !== 'error';
  return (
    <Field
      label="Templates"
      group
      description="One or more templates this binding attaches to the state."
      error={
        attachments?.status === 'error'
          ? `Couldn't read the templates attached to this state: ${attachments.message}`
          : undefined
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
        {attachments?.status === 'loading' ? (
          <span
            role="status"
            style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
          >
            Reading the templates attached to this state…
          </span>
        ) : null}
        {read && names.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>No templates available.</p>
        ) : null}
        {names.map((name) => (
          <TemplateCheckbox
            key={name}
            name={name}
            checked={checked.includes(name)}
            attachedOnSave={attached !== undefined && !attached.includes(name)}
            onToggle={onToggle}
          />
        ))}
      </div>
    </Field>
  );
}

/** One template of the checklist, with the hint of a checked one a save attaches. */
function TemplateCheckbox({
  name,
  checked,
  attachedOnSave,
  onToggle,
}: {
  readonly name: string;
  readonly checked: boolean;
  readonly attachedOnSave: boolean;
  readonly onToggle: (name: string, checked: boolean) => void;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <Checkbox
        checked={checked}
        label={name}
        onCheckedChange={(next) => {
          onToggle(name, next);
        }}
      />
      {checked && attachedOnSave ? (
        <span style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}>
          {ATTACH_ON_USE_HINT}
        </span>
      ) : null}
    </div>
  );
}
