/**
 * Schema readers for the template attach form: a template's parameter schema, its
 * declaration schema (the shape of the static values an attachment stores), whether a
 * declaration schema carries any field, its close-input schema, and the object-level paths a
 * fragment may land on.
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
 * A template's parameters as the object schema the attach form draws: each parameter under its
 * name with its default, and required where it has none (an explicit empty or `null` default is
 * one). A parameter's schema is a document of its own, so its pointers are read from where it
 * stands. `{}` when the template takes no parameter.
 */
export function paramsSchema(template: StateTemplateListItem | undefined): JsonSchema {
  const parameters = Object.entries(template?.parameters ?? {});
  if (parameters.length === 0) return {};
  return {
    type: 'object',
    properties: Object.fromEntries(
      parameters.map(([name, parameter]) => {
        const token = name.replace(/~/g, '~0').replace(/\//g, '~1');
        const schema = referencesFrom(`#/properties/${token}`, parameter.schema) as JsonSchema;
        return [name, 'default' in parameter ? { ...schema, default: parameter.default } : schema];
      }),
    ),
    required: parameters.filter(([, parameter]) => !('default' in parameter)).map(([name]) => name),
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

/**
 * The schema of the input a template's close program takes, read from the document's
 * `reconcile.input.schema`; `null` when the close program takes no input.
 */
export function closeInputSchema(template: StateTemplateListItem | undefined): JsonSchema | null {
  const reconcile = template?.reconcile as
    { input?: { schema?: unknown } | null } | null | undefined;
  const schema = reconcile?.input?.schema;
  if (typeof schema !== 'object' || schema === null) return null;
  return schema as JsonSchema;
}

/**
 * The object-level paths an attachment may land on — the document root (`[]`) plus every
 * nested object property, walked from the state's resolved `effective_schema`. A template's
 * fragment composes onto an object, so only object levels are offered.
 */
export function objectLevelPaths(schema: JsonSchema | undefined): string[][] {
  const paths: string[][] = [[]];
  const walk = (node: JsonSchema | undefined, prefix: string[]): void => {
    const props = node?.properties;
    if (props === undefined) return;
    for (const [key, child] of Object.entries(props)) {
      const childSchema = child;
      if (childSchema.type === 'object' || childSchema.properties !== undefined) {
        const next = [...prefix, key];
        paths.push(next);
        walk(childSchema, next);
      }
    }
  };
  walk(schema, []);
  return paths;
}
