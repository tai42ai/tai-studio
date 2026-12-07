/**
 * TanStack Query keys for the members surface. Centralising the keys keeps the
 * query definitions and any later invalidation referring to the same tuples.
 */

/** Key for the aggregated membership read (`GET /api/auth/members`). */
export const membersKey = ['members'] as const;

/** Key for the declared member-action catalog (`GET /api/auth/member-actions`). */
export const memberActionsKey = ['member-actions'] as const;

/** Key for a person's limits read (`GET /api/limits/{person}`). */
export const personLimitsKey = (person: string) => ['person-limits', person] as const;

/** Key for the team-things view over a person's principals (`GET /api/ownership/team-things`). */
export const teamThingsKey = (owners: readonly string[]) => ['team-things', ...owners] as const;
