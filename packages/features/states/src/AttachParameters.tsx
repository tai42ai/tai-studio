/**
 * The parameters of the template being attached, one row each in the template's order. One with
 * a default stands under a tick that leaves it to that default; a cleared tick, or no default,
 * draws the parameter's own field.
 */
import type { StateTemplateListItem } from '@tai42/api-client';
import {
  Checkbox,
  Field,
  formatReadbackValue,
  type JsonSchema,
  SchemaForm,
  type SchemaFormErrors,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface AttachParametersProps {
  readonly template: StateTemplateListItem;
  /** The schema of the parameters drawn as fields, those left to their default not among them. */
  readonly schema: JsonSchema;
  /** The value of every field drawn. */
  readonly values: Readonly<Record<string, unknown>>;
  readonly errors: SchemaFormErrors;
  readonly onChange: (values: unknown) => void;
  /** Leave the parameter to the template's default, or give it a value of its own. */
  readonly onUseDefault: (name: string, useDefault: boolean) => void;
}

export function AttachParameters({
  template,
  schema,
  values,
  errors,
  onChange,
  onUseDefault,
}: AttachParametersProps): ReactNode {
  return (
    <Field label="Parameters" group>
      {Object.entries(template.parameters).map(([name, parameter]) => {
        const property = schema.properties?.[name];
        const field =
          property === undefined ? (
            <div className="tai-field">
              <span className="tai-field-label">{name}</span>
              <span>{formatReadbackValue(parameter.default, undefined, parameter.schema)}</span>
            </div>
          ) : (
            <SchemaForm
              schema={{ type: 'object', properties: { [name]: property }, required: [name] }}
              value={values}
              onChange={onChange}
              errors={errors}
            />
          );
        const key = `${template.name}:${name}`;
        if (!('default' in parameter)) return <div key={key}>{field}</div>;
        return (
          <div key={key} role="group" aria-label={name} className="tai-stack tai-stack-2">
            <Checkbox
              label="Use the template's default"
              checked={property === undefined}
              onCheckedChange={(next) => {
                onUseDefault(name, next);
              }}
            />
            {field}
          </div>
        );
      })}
      <p className="tai-field-hint" style={{ margin: 0 }}>
        A parameter left to the template&apos;s default is not stored: the default applies, also
        when the template changes it.
      </p>
    </Field>
  );
}
