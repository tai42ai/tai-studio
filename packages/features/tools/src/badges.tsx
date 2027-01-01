/**
 * A tool's DECLARED capability badges (plugin-declared ∪ operator overlay, merged
 * by {@link buildToolViews}). A badge is INFORMATIONAL — it describes what a tool
 * says it touches (e.g. `network`, `filesystem`) — never a gate the server
 * enforces. Every surface renders the same chips under the same tooltip so the
 * label can never be mistaken for a permission.
 */
import { BADGES_NOTE, CapabilityBadges } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The shared informational note, re-exported under this package's local name. */
export { BADGES_NOTE as BADGES_INFORMATIONAL_NOTE };

/**
 * Read-only badge chips under a tooltip stating they are declared, not enforced.
 * Renders nothing when there are none — a tool with no declared badge shows no row.
 */
export function ToolBadges({ badges }: { readonly badges: readonly string[] }): ReactNode {
  return <CapabilityBadges badges={badges} data-testid="tool-badges" />;
}
