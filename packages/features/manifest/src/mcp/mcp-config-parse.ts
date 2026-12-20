/** Entry/schema shaping for the MCP config editor: loose-shape readers plus the
 *  JSON-buffer parse both config views persist through. */
import { type ConnectorRef, schemas } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';
import { errorMessage } from '@tai42/studio-sdk';

/** A plain object view of one entry, tolerating a loose/absent shape. */
export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The string members of a possibly-absent, possibly-loose array field. */
export function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

/** The connector back-reference on a managed entry, or `null` for a hand-authored one (no
 *  marker, or `null`). A present marker that is not a `ConnectorRef` throws: entries reach
 *  here from the validated manifest read or through `parseEntries`, which refuses one. */
export function connectorRefOf(entry: unknown): ConnectorRef | null {
  const managed = asRecord(entry).managed;
  return managed === undefined || managed === null ? null : schemas.connectorRef.parse(managed);
}

/** Why the entry's present `managed` marker is not a `ConnectorRef`, or `undefined` when it
 *  is one or the entry carries none. */
function managedMarkerProblem(entry: unknown): string | undefined {
  const managed = asRecord(entry).managed;
  if (managed === undefined || managed === null) return undefined;
  const parsed = schemas.connectorRef.safeParse(managed);
  if (parsed.success) return undefined;
  return parsed.error.issues
    .map((issue) =>
      issue.path.length === 0 ? issue.message : `${issue.path.join('.')}: ${issue.message}`,
    )
    .join('; ');
}

/**
 * The name of the installed item that wrote a managed entry: an `mcp-server` item's own
 * entry (no sub-service) is titled by the item, a connector item's sub-service entry
 * `<item>_<sub_service>`. `undefined` where the title does not follow that rule.
 */
export function managedItemName(entry: unknown, managed: ConnectorRef): string | undefined {
  const title = asRecord(entry).title;
  if (typeof title !== 'string') return undefined;
  if (managed.sub_service === null) return title;
  const suffix = `_${managed.sub_service}`;
  return title.endsWith(suffix) && title.length > suffix.length
    ? title.slice(0, -suffix.length)
    : undefined;
}

/** One installed item: its kind and the listing ref it was installed from. */
export interface InstalledItem {
  readonly kind: string;
  readonly ref: string;
}

/** item name → every installed item of that name. */
export type InstalledItems = ReadonlyMap<string, readonly InstalledItem[]>;

/** The listing ref of the one installed item named `name` (of `kind`, where given), or
 *  `undefined` where none or several match. */
export function installedRefOf(
  items: InstalledItems,
  name: string,
  kind?: string,
): string | undefined {
  const matches = (items.get(name) ?? []).filter(
    (item) => kind === undefined || item.kind === kind,
  );
  return matches.length === 1 ? matches[0]?.ref : undefined;
}

/** The base tool name a composed `tool:ext[:ext]` token was built from. */
export function baseToolOf(token: string): string {
  const separator = token.indexOf(':');
  return separator === -1 ? token : token.slice(0, separator);
}

export const STRIPPED_FIELDS = ['include', 'exclude', 'managed'] as const;

/**
 * A shallow clone of an object schema with `fields` removed from `properties` and
 * `required`, so the schema-driven form renders the transport config only and the
 * tool lists / provenance are handled by dedicated surfaces (rather than as raw
 * free-text string arrays). Non-object schemas pass through untouched.
 */
export function stripSchemaFields(schema: JsonSchema, fields: readonly string[]): JsonSchema {
  const record = asRecord(schema);
  const properties = record.properties;
  if (typeof properties !== 'object' || properties === null) return schema;
  const nextProperties: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties as Record<string, unknown>)) {
    if (!fields.includes(key)) nextProperties[key] = value;
  }
  const next: Record<string, unknown> = { ...record, properties: nextProperties };
  if (Array.isArray(record.required)) {
    next.required = record.required.filter(
      (key) => typeof key !== 'string' || !fields.includes(key),
    );
  }
  return next;
}

/** Parse the raw JSON buffer into an MCP array, raising a loud message on any
 *  problem, an entry's malformed `managed` marker among them. Shared by the JSON-view
 *  save and the JSON→form switch. */
export function parseEntries(text: string): { entries: unknown[] } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { error: `Invalid JSON: ${errorMessage(error)}` };
  }
  if (!Array.isArray(parsed)) {
    return { error: 'The MCP config must be a JSON array of server entries.' };
  }
  for (const [index, entry] of parsed.entries()) {
    const problem = managedMarkerProblem(entry);
    if (problem !== undefined) {
      return { error: `Server ${String(index + 1)} has an invalid "managed" marker: ${problem}` };
    }
  }
  return { entries: parsed };
}
