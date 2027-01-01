/**
 * The jq input every field a binding owns renders through — the Subject/Scope
 * expressions, a custom injection or update jq, an adapter escape hatch, an op-id.
 *
 * It reuses the form door pattern: when a host has injected an expression editor
 * through {@link ExpressionFieldContext} (the visual jq editor from
 * `@tai42/jq-studio`), that door renders here; with no door it falls back to a
 * plain multiline textarea, so this package keeps NO edge to the jq subgraph.
 *
 * The template jq a field is given are offered as an autocomplete source: an
 * `Insert` control per jq name appends the call `tjq_<callName>({…})` to the
 * expression, under the call name the suggestion carries.
 */
import { type ReactNode, useContext } from 'react';

import { Field } from '../components/field';
import { PlusIcon } from '../components/icons';
import { Textarea } from '../components/inputs';
import { Button } from '../components/primitives';
import {
  type ExpressionFieldComponent,
  ExpressionFieldContext,
  type ExpressionFieldProps,
  type ExpressionInputShape,
} from '../schema-form/context';
import { generateTemplateCall } from './adapter';

/** One template jq offered as an insertable autocomplete entry. */
export interface TemplateJqSuggestion {
  /** The jq reference, e.g. `active` or the attachment-qualified `tally.bump`. */
  readonly ref: string;
  readonly purpose: 'input' | 'update';
  readonly description?: string;
  /** The call name the host's naming gives this jq. */
  readonly callName: string;
}

export interface BindingJqFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly description?: ReactNode;
  readonly error?: string;
  readonly placeholder?: string;
  /** What `.` and each `$name` variable hold here, handed to the injected editor. */
  readonly shape?: ExpressionInputShape;
  /** Template jq offered as `tjq_<callName>({…})` inserts under the field. */
  readonly suggestions?: readonly TemplateJqSuggestion[];
  /**
   * Render the field's own visible label visually hidden while keeping it as the
   * control's accessible name — for a field mounted under a group header that
   * already shows the label (a `TemplatedTextField` slot). Off by default, so a
   * bare use (a mapping row's jq) keeps its visible label.
   */
  readonly hideLabel?: boolean;
  /** Take no edit: the injected editor is read-only, the textarea and the inserts disabled. */
  readonly disabled?: boolean;
}

/**
 * Append a `tjq_<callName>({…})` template call to the current expression (space-separated
 * when non-empty).
 */
export function appendTjq(current: string, callName: string): string {
  const call = generateTemplateCall(callName, []);
  const trimmed = current.trim();
  return trimmed === '' ? call : `${trimmed} ${call}`;
}

/** The expression door the host injects. */
function InjectedDoor({
  component: Door,
  ...props
}: ExpressionFieldProps & { readonly component: ExpressionFieldComponent }): ReactNode {
  return <Door {...props} />;
}

export function BindingJqField({
  label,
  value,
  onChange,
  description,
  error,
  placeholder,
  shape,
  suggestions = [],
  hideLabel = false,
  disabled = false,
}: BindingJqFieldProps): ReactNode {
  const door = useContext(ExpressionFieldContext);
  // A stable hook for e2e: the injected jq editor owns its own DOM, so the wrapper
  // carries the field's identity (`binding-jq-<label>`) for the driver to locate.
  const testId = `binding-jq-${label.trim().replace(/\s+/g, '-').toLowerCase()}`;
  // Only `input`-purpose jq are callable from an expression; an `update` jq returns an
  // op batch and is picked solely by an update's own select — never offered as an insert.
  const inputSuggestions = suggestions.filter((suggestion) => suggestion.purpose === 'input');

  return (
    <div
      data-testid={testId}
      // The label-hide is scoped to a direct-child jq editor: the injected door is a
      // direct child here, so a group header above it becomes the single visible label.
      className={hideLabel ? 'tai-templated-inline--grouped' : undefined}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}
    >
      {door !== undefined ? (
        <InjectedDoor
          component={door}
          label={label}
          value={value}
          onChange={onChange}
          description={description}
          error={error}
          shape={shape}
          multiline
          readOnly={disabled}
        />
      ) : (
        <Field label={label} hideLabel={hideLabel} description={description} error={error}>
          <Textarea
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            aria-invalid={error !== undefined ? true : undefined}
          />
        </Field>
      )}
      {inputSuggestions.length > 0 ? (
        <div
          role="group"
          aria-label={`Insert template jq into ${label}`}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--tai-space-1)' }}
        >
          {inputSuggestions.map((suggestion) => (
            <Button
              key={suggestion.ref}
              type="button"
              variant="secondary"
              disabled={disabled}
              // A compact outlined pill: the leading plus reads it as an insert
              // affordance so the monospace call text is a control, not stray code.
              style={{
                minHeight: 'auto',
                padding: 'var(--tai-space-1) var(--tai-space-2)',
                borderRadius: 'var(--tai-radius-full)',
                fontFamily: 'var(--tai-font-mono)',
                fontSize: 'var(--tai-text-sm)',
              }}
              title={
                suggestion.description !== undefined && suggestion.description !== ''
                  ? `${suggestion.purpose} — ${suggestion.description}`
                  : suggestion.purpose
              }
              onClick={() => {
                onChange(appendTjq(value, suggestion.callName));
              }}
            >
              <PlusIcon />
              {generateTemplateCall(suggestion.callName, [])}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
