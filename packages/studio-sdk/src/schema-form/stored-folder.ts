/**
 * The contract's stored folder inside a schema-described value: the type stamps
 * `x-tai42-stored-folder: true` on its own schema, and its `files` member is the
 * platform's — a read returns it, no request body carries it. The walk sees the schema
 * as the form draws it, through `classifySchema` and `activeVariantIndex`.
 */
import { isRecord } from '../guards';
import { classifySchema } from './classify';
import type { JsonSchema } from './types';
import { activeVariantIndex } from './union';

const STORED_FOLDER_KEYWORD = 'x-tai42-stored-folder';

/** Is this (ref-resolved) schema the contract's stored folder, by its mark? */
export function isStoredFolder(schema: JsonSchema): boolean {
  return schema[STORED_FOLDER_KEYWORD] === true;
}

/**
 * `value` with every stored folder's `files` left out, the schema deciding which
 * objects are stored folders. Every other member, one the schema does not declare among
 * them, is kept as given; the input is never mutated. An unresolvable `$ref` throws.
 */
export function withoutStoredFolderFiles<T>(
  value: T,
  schema: JsonSchema,
  root: JsonSchema = schema,
): T {
  return stripped(value, schema, root) as T;
}

function stripped(value: unknown, schema: JsonSchema, root: JsonSchema): unknown {
  const { model, schema: resolved } = classifySchema(schema, root);
  if (isStoredFolder(resolved)) {
    if (!isRecord(value)) return value;
    return Object.fromEntries(Object.entries(value).filter(([member]) => member !== 'files'));
  }
  switch (model.kind) {
    case 'object': {
      if (!isRecord(value)) return value;
      const next: Record<string, unknown> = { ...value };
      for (const [name, property] of model.properties) {
        if (Object.hasOwn(value, name)) next[name] = stripped(value[name], property, root);
      }
      return next;
    }
    case 'record':
      if (!isRecord(value)) return value;
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, stripped(entry, model.values, root)]),
      );
    case 'array':
      if (!Array.isArray(value)) return value;
      return value.map((item: unknown) => stripped(item, model.items, root));
    case 'union': {
      const index = activeVariantIndex(value, model.variants, model.discriminator, root);
      const variant = model.variants[index];
      return variant === undefined ? value : stripped(value, variant.schema, root);
    }
    default:
      return value;
  }
}
