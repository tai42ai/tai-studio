/** The marketplace's installed items by name, and the install ref an entry's item resolves
 *  to: the read-only cards' provenance. */
import type { MarketplaceInstalled } from '@tai42/api-client';

/** One installed item: its kind and the listing ref it was installed from. */
export interface InstalledItem {
  readonly kind: string;
  readonly ref: string;
}

/** item name → every installed item of that name. */
export type InstalledItems = ReadonlyMap<string, readonly InstalledItem[]>;

/** The installed listing's items by name, empty while the listing is not read. */
export function buildInstalledItems(installed: MarketplaceInstalled | undefined): InstalledItems {
  const items = new Map<string, InstalledItem[]>();
  for (const row of installed?.installed ?? []) {
    for (const item of row.items) {
      const found = { kind: item.kind, ref: row.ref };
      const existing = items.get(item.name);
      if (existing === undefined) items.set(item.name, [found]);
      else existing.push(found);
    }
  }
  return items;
}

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
