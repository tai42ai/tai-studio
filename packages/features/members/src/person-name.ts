import type { MemberRow } from '@tai42/api-client';

/**
 * A people row's Person cell: the member's email, or, for a person the platform holds, its one
 * principal's display name.
 */
export function personName(row: MemberRow): string {
  if (row.email !== null) return row.email;
  const [principal] = row.principals;
  if (principal === undefined) {
    throw new Error(`directory row ${row.id} names neither an email nor a principal`);
  }
  return principal.display_name;
}
