/** Pure readings of a marketplace plugin's detail that the install forms seed from. */
import type { MarketplaceDelivery, MarketplacePluginDetail } from '@tai42/api-client';

/** How the listing's latest version is delivered, as the registry sends it; `null` where it sends none. */
export function deliveryOf(detail: MarketplacePluginDetail): MarketplaceDelivery | null {
  return detail.latest?.delivery ?? null;
}

/** Per required env var of the listing's latest version, the items that need it, comma-separated. */
export function requiredEnvHints(detail: MarketplacePluginDetail): Record<string, string> {
  const items = new Map<string, string[]>();
  for (const item of detail.latest?.items ?? []) {
    for (const { name } of item.required_env) {
      items.set(name, [...(items.get(name) ?? []), item.name]);
    }
  }
  return Object.fromEntries([...items].map(([name, needing]) => [name, needing.join(', ')]));
}
