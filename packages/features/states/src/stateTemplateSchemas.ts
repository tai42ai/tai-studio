/**
 * Schema readers for the template forms: the schema of the parameters the attach form draws, a
 * template's declaration schema (the shape of the static values an attachment stores), and
 * whether a declaration schema carries any field.
 */
import type { StateTemplateListItem } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';

/** The keywords whose value maps names to schemas. */
const SCHEMA_MAPS: ReadonlySet<string> = new Set([
  'properties',
  'patternProperties',
  'dependentSchemas',
  '$defs',
  'definitions',
]);
/** The keywords whose value is data, not a schema. */
const DATA_KEYWORDS: ReadonlySet<string> = new Set(['default', 'const', 'enum', 'examples']);

/**
 * `node`, whose pointers start at its document's root, once that document stands at `base`. A
 * named anchor stays as written.
 */
function referencesFrom(base: string, node: unknown): unknown {
  if (Array.isArray(node)) return node.map((item: unknown) => referencesFrom(base, item));
  if (typeof node !== 'object' || node === null) return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]: [string, unknown]) => {
      if (key === '$ref' && typeof value === 'string' && /^#(\/|$)/.test(value)) {
        return [key, `${base}${value.slice(1)}`];
      }
      if (DATA_KEYWORDS.has(key)) return [key, value];
      if (SCHEMA_MAPS.has(key) && typeof value === 'object' && value !== null) {
        return [
          key,
          Object.fromEntries(
            Object.entries(value).map(([name, schema]: [string, unknown]) => [
              name,
              referencesFrom(base, schema),
            ]),
          ),
        ];
      }
      return [key, referencesFrom(base, value)];
    }),
  );
}

/**
 * The object schema of the parameters the attach form draws a field for, each required: those
 * with no default (an explicit empty or `null` default is one), and of the rest the ones `own`
 * names, given a value of their own. A parameter's schema is a document of its own, so its
 * pointers are read from where it stands. `{}` when no field is drawn.
 */
export function paramsSchema(
  template: StateTemplateListItem | undefined,
  own: ReadonlySet<string>,
): JsonSchema {
  const drawn = Object.entries(template?.parameters ?? {}).filter(
    ([name, parameter]) => !('default' in parameter) || own.has(name),
  );
  if (drawn.length === 0) return {};
  return {
    type: 'object',
    properties: Object.fromEntries(
      drawn.map(([name, parameter]) => {
        const token = name.replace(/~/g, '~0').replace(/\//g, '~1');
        const schema = referencesFrom(`#/properties/${token}`, parameter.schema) as JsonSchema;
        return [name, 'default' in parameter ? { ...schema, default: parameter.default } : schema];
      }),
    ),
    required: drawn.map(([name]) => name),
  };
}

/**
 * A template's declaration schema, read from the document's `declarations.schema`;
 * `null`/absent means the template declares nothing.
 */
export function declarationsSchema(template: StateTemplateListItem | undefined): JsonSchema | null {
  const declarations = template?.declarations;
  if (declarations === null || declarations === undefined) return null;
  const schema = (declarations as { schema?: unknown }).schema;
  if (typeof schema !== 'object' || schema === null) return null;
  return schema as JsonSchema;
}

/** Whether a schema of the form carries at least one field to fill. */
export function declaresAnything(schema: JsonSchema | null): schema is JsonSchema {
  return schema !== null && Object.keys(schema).length > 0;
}
