/**
 * Manifest-shape helpers around the `!ENV ${KEY}` secret references an MCP entry
 * carries (the marker grammar itself is the studio-sdk's `env-markers` module): the
 * leaf at a manifest path, read and replaced, and whether a record entry is an `env`
 * map entry. The server's shared validator is the authority on danglers.
 */
import type { RecordEntryContext } from '@tai42/studio-sdk';

import { asRecord } from './mcp-config-parse';

/**
 * The value under `root` at a path of segments (`0`, `config`, `env`, `KEY`), or
 * `undefined` when any segment does not resolve. Array segments index by number; object
 * segments key by name.
 */
export function leafAt(root: unknown, path: readonly string[]): unknown {
  let node: unknown = root;
  for (const segment of path) {
    if (Array.isArray(node)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= node.length) return undefined;
      node = node[index];
    } else if (typeof node === 'object' && node !== null) {
      if (!Object.hasOwn(node, segment)) return undefined;
      node = (node as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return node;
}

/** A copy of `root` whose value at `path`, one that {@link leafAt} resolves, is `leaf`. */
export function withLeafAt(root: unknown, path: readonly string[], leaf: unknown): unknown {
  const [segment, ...rest] = path;
  if (segment === undefined) return leaf;
  if (Array.isArray(root)) {
    return root.map((item: unknown, index) =>
      index === Number(segment) ? withLeafAt(item, rest, leaf) : item,
    );
  }
  const record = asRecord(root);
  return { ...record, [segment]: withLeafAt(record[segment], rest, leaf) };
}

/**
 * Whether a record entry belongs to an `env` map (the secret-bearing map on an MCP
 * entry) — its containing record field is named `env`. The renderer mounts the
 * masked SecretRefField for these and the built-in value editor for every other map.
 */
export function isEnvEntry(entry: RecordEntryContext): boolean {
  return entry.mapPath === 'env' || entry.mapPath.endsWith('.env');
}
