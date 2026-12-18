import type { schemas } from '@tai42/api-client';

/**
 * A session's label: the key of the record that opened it — an address, a linked person, a
 * schedule's or a hook's key — else its agent's name.
 */
export function sessionLabel(session: Pick<schemas.Session, 'agent' | 'origin'>): string {
  return session.origin?.key ?? session.agent;
}
