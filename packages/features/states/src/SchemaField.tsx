/**
 * `SchemaField` — the ONE control that authors a state's base JSON schema, which the
 * platform serves as the `TemplatedText | dict` union: an inline schema document, or a
 * template (a stored `id` or inline `content`, + render `kwargs`) whose rendered value is the
 * schema.
 *
 * It composes the shared {@link TemplatedTextField}, so the source toggle, the stored-template
 * picker with its loading, error and storage-absent states, and the render parameters are that
 * control's. The served value says what the inline source holds:
 *  - a template text (`content`) → that text and its render parameters, whatever the text looks
 *    like: the platform renders it, so even one that is valid JSON is not the schema itself.
 *  - a schema dict, or nothing yet → the {@link SchemaEditor}'s JSON, stored verbatim and never
 *    rendered, so it takes no render parameters.
 *
 * Validity flows up through `onChange`, so the caller gates its save on it beside the editor's
 * own message. An empty inline source is an unset schema.
 */
import { schemas, type TemplatedText } from '@tai42/api-client';
import {
  Field,
  lintSchemaText,
  SchemaEditor,
  type TemplatedTextCatalog,
  TemplatedTextField,
  Textarea,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

/** The served base-schema value: an inline JSON-schema dict or a templated-text reference. */
export type SchemaUnion = TemplatedText | Record<string, unknown>;

/** What {@link SchemaField} reports up on every edit: the union value and its validity. */
export interface SchemaFieldChange {
  /** The union value, or `null` when the schema is unset (an empty inline source). */
  readonly schema: SchemaUnion | null;
  /** False while the inline editor holds unparseable text — the caller blocks its save. */
  readonly valid: boolean;
}

/**
 * The template a value carries, a stored `id` or inline `content`, or `null` for a schema
 * dict. A value parses as templated-text (the strict `content` XOR `id` shape) exactly when it
 * is that arm — a JSON Schema carries `type`/`properties`/etc. and never matches — so this
 * mirrors the platform's own `TemplatedText | dict` union resolution.
 */
export function schemaTemplate(value: SchemaUnion | null | undefined): TemplatedText | null {
  if (value === null || value === undefined) return null;
  const parsed = schemas.templatedText.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export interface SchemaFieldProps {
  readonly label: string;
  readonly description?: string;
  readonly value: SchemaUnion | null;
  readonly onChange: (change: SchemaFieldChange) => void;
  /** The storage-presence + stored-template catalog the picker reads (built once per form). */
  readonly catalog: TemplatedTextCatalog;
}

export function SchemaField({
  label,
  description,
  value,
  onChange,
  catalog,
}: SchemaFieldProps): ReactNode {
  const template = schemaTemplate(value);
  // Fixed by the served value: the draft names no inline form while a stored template is picked.
  const [holdsTemplateText] = useState(template?.content !== undefined);

  return (
    <TemplatedTextField
      label={label}
      description={description}
      value={value === null ? null : (template ?? { content: JSON.stringify(value, null, 2) })}
      templates={catalog.templates}
      templatesLoading={catalog.loading}
      templatesError={catalog.error}
      onTemplatesRetry={catalog.onRetry}
      inlineTakesKwargs={holdsTemplateText}
      storageAbsent={catalog.storageAbsent}
      storagePresenceLoading={catalog.storagePresenceLoading}
      onChange={(next) => {
        if (next?.content === undefined || holdsTemplateText) {
          onChange({ schema: next, valid: true });
          return;
        }
        const { schema, valid } = lintSchemaText(next.content, false);
        onChange({ schema, valid });
      }}
      // The control's group header already draws the field label + description, so the inline
      // editor's own heading is hidden (`hideLabel`) and stays its accessible name.
      renderInline={({ label: inlineLabel, value: text, onChange: onInline, hideLabel }) =>
        holdsTemplateText ? (
          <Field
            label={inlineLabel}
            hideLabel={hideLabel}
            description="Template text. Rendered with its parameters, it must give the schema as JSON."
          >
            <Textarea
              value={text}
              rows={10}
              className="tai-textarea-mono"
              spellCheck={false}
              onChange={(event) => {
                onInline(event.target.value);
              }}
            />
          </Field>
        ) : (
          <SchemaEditor
            value={text}
            requireTitle={false}
            label={inlineLabel}
            hideLabel={hideLabel}
            onChange={(change) => {
              onInline(change.text);
            }}
          />
        )
      }
    />
  );
}
