/**
 * TanStack Query keys for the Connections screen. Centralised so the queries and
 * the mutations that invalidate them can never drift apart.
 */
export const CONNECTORS_KEY = ['connectors'] as const;
export const CONNECTIONS_KEY = ['connections'] as const;

/** The key for a single connection's record. */
export function connectionKey(id: string): readonly ['connection', string] {
  return ['connection', id];
}
