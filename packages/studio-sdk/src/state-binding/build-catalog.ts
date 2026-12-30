/**
 * Map the api-client's list shapes into the editor's catalogs, so every door screen
 * feeds `StateBindingEditor` the same way. Pure data transforms; the api-client types
 * are imported type-only (this package keeps no runtime edge to the client).
 */
import type { StateAttachmentRow, StateListItem, StateTemplateListItem } from '@tai42/api-client';

import { isRecord } from '../guards';
import { referencedNode, statedUnions } from '../schema-form/resolve';
import type { JsonSchema } from '../schema-form/types';
import type {
  BindingStateAttachments,
  BindingStateOption,
  BindingTemplateJqOption,
  BindingTemplateOption,
  SchemaFieldPath,
} from './types';

/** The template catalog (with each template's template jq) from `listStateTemplates()`. */
export function templatesCatalogFromList(
  items: readonly StateTemplateListItem[],
): BindingTemplateOption[] {
  return items.map((item) => {
    const templateJq: BindingTemplateJqOption[] =
      item.template_jq === null
        ? []
        : Object.entries(item.template_jq).map(([name, jq]) => ({
            name,
            purpose: jq.purpose,
            description: jq.description,
            params: jq.params,
            writes: jq.writes,
          }));
    return { name: item.name, description: item.description, templateJq };
  });
}

/** The templates attached to a state, each with its programs, from `listStateAttachments()`. */
export function attachedTemplatesFromList(
  rows: readonly Pick<StateAttachmentRow, 'template' | 'attached'>[],
): BindingTemplateOption[] {
  return rows.map(({ template, attached }) =>
    attached === null
      ? { name: template, templateJq: [] }
      : { name: template, description: attached.description, templateJq: attached.programs },
  );
}

/**
 * The states catalog from `listStates()`, each state carrying the read of its attached
 * templates when `attachments` holds one (the states the binding names).
 */
export function statesCatalogFromList(
  states: readonly StateListItem[],
  attachments: ReadonlyMap<string, BindingStateAttachments>,
): BindingStateOption[] {
  return states.map((state) => {
    const read = attachments.get(state.name);
    const option = { name: state.name, owner: state.owner };
    return read === undefined ? option : { ...option, attachments: read };
  });
}

/** A schema met on the way down, with the nodes whose `$ref`s led to it. */
interface SchemaPart {
  readonly schema: unknown;
  readonly followed: readonly JsonSchema[];
}

/**
 * Every node that says something of the value a part describes: the schema itself, what its
 * `$ref` names, and each branch of its `allOf`, `anyOf` and `oneOf`. A `$ref` back to a node
 * already followed on the way ends there, as does one the document does not hold.
 */
function nodesOf(
  { schema, followed }: SchemaPart,
  root: JsonSchema,
): { readonly node: JsonSchema; readonly followed: readonly JsonSchema[] }[] {
  if (!isRecord(schema)) return [];
  const node: JsonSchema = schema;
  const target = node.$ref === undefined ? undefined : referencedNode(node.$ref, root);
  const parts: SchemaPart[] = [node.allOf ?? [], ...statedUnions(node)]
    .flat()
    .map((branch) => ({ schema: branch, followed }));
  if (target !== undefined && !followed.includes(target)) {
    parts.push({ schema: target, followed: [...followed, target] });
  }
  return [{ node, followed }, ...parts.flatMap((part) => nodesOf(part, root))];
}

/**
 * Flatten a JSON schema into selectable field paths (top-level and every nested object
 * level, a recursive one once), each labelled with its dotted path — the picker source for
 * the adapter's `output`/`input` roots. A field several branches name is listed once, with
 * the fields each gives it. A non-object or property-less schema yields no fields (the field
 * control then falls back to a free path input).
 */
export function fieldPathsFromSchema(schema: unknown): SchemaFieldPath[] {
  if (!isRecord(schema)) return [];
  const root: JsonSchema = schema;
  const out: SchemaFieldPath[] = [];
  const walk = (parts: readonly SchemaPart[], prefix: readonly string[]): void => {
    const fields = new Map<string, SchemaPart[]>();
    for (const { node, followed } of parts.flatMap((part) => nodesOf(part, root))) {
      for (const [key, child] of Object.entries(node.properties ?? {})) {
        const part = { schema: child, followed };
        const known = fields.get(key);
        if (known === undefined) fields.set(key, [part]);
        else known.push(part);
      }
    }
    for (const [key, children] of fields) {
      const path = [...prefix, key];
      out.push({ path, label: path.join('.') });
      walk(children, path);
    }
  };
  walk([{ schema: root, followed: [root] }], []);
  return out;
}
