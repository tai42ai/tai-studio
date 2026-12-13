/**
 * The editor's *Kind settings* section: `SchemaForm` from the chosen kind's settings schema
 * over the version's `kind_settings` as stored. A kind whose schema declares no setting has
 * no such section.
 */
import type { AgentKind } from '@tai42/api-client';
import { Field, type JsonSchema, SchemaForm } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EditorSection } from './EditorSection';

/** The kind's settings schema, or `null` where it declares no setting. */
export function kindSettingsSchema(kind: AgentKind | undefined): JsonSchema | null {
  const schema = kind?.kind_settings_schema;
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) return null;
  const properties = (schema as { properties?: unknown }).properties;
  if (properties === null || typeof properties !== 'object') return null;
  return Object.keys(properties).length === 0 ? null : (schema as JsonSchema);
}

export interface AgentKindSettingsSectionProps {
  readonly schema: JsonSchema;
  readonly value: Readonly<Record<string, unknown>>;
  readonly onChange: (value: Record<string, unknown>) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AgentKindSettingsSection({
  schema,
  value,
  onChange,
  error,
  disabled,
}: AgentKindSettingsSectionProps): ReactNode {
  return (
    <EditorSection id="agent-kind-settings" title="Kind settings">
      <Field label="Kind settings" hideLabel group error={error}>
        <fieldset
          disabled={disabled}
          style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}
        >
          <SchemaForm
            schema={schema}
            value={value}
            idPrefix="agent-kind-settings"
            onChange={(next) => {
              // An object schema's form yields an object; anything else is a broken schema.
              if (next === null || typeof next !== 'object' || Array.isArray(next)) {
                throw new Error('The kind settings form produced a value that is not an object.');
              }
              onChange(next as Record<string, unknown>);
            }}
          />
        </fieldset>
      </Field>
    </EditorSection>
  );
}
