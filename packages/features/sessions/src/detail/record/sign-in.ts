/** Which connector a session's turns sign in through, read from the kinds. */
import type { AgentKindListing } from '@tai42/api-client';

/** The connector the kind signs in through; `null` where it names none or is not installed. */
export function signInConnectorOf(kinds: AgentKindListing, kind: string): string | null {
  return kinds.items.find((entry) => entry.name === kind)?.signin_connector ?? null;
}
