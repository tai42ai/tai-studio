/** The installs that wrote the config's entries: the marketplace's installed `mcp-server` items
 *  by name. */
import type { MarketplaceInstalled } from '@tai42/api-client';

/** item name → the listing ref of every installed `mcp-server` item of that name. */
export type InstalledItems = ReadonlyMap<string, readonly string[]>;

/** The installed listing's `mcp-server` items, empty while the listing is not read. */
export function buildInstalledItems(installed: MarketplaceInstalled | undefined): InstalledItems {
  const items = new Map<string, string[]>();
  for (const row of installed?.installed ?? []) {
    for (const item of row.items) {
      if (item.kind !== 'mcp-server') continue;
      items.set(item.name, [...(items.get(item.name) ?? []), row.ref]);
    }
  }
  return items;
}

/** The listing ref of the one installed item named `name`, or `undefined` where none or several
 *  match. */
export function installedRefOf(items: InstalledItems, name: string): string | undefined {
  const refs = items.get(name) ?? [];
  return refs.length === 1 ? refs[0] : undefined;
}
