/** Principal (identity) reference, row, listing and delete-result schemas. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/**
 * A compact reference to a principal — the owner of a key, or the human behind a
 * session — carried inline on payloads that name one.
 */
export const principalRef = openapi.principalRef;
export type PrincipalRef = z.infer<typeof principalRef>;

/**
 * A principal's kind: `human` (logs in interactively) or `service` (holds keys only,
 * never logs in).
 */
export const principalKind = openapi.principal.shape.kind;
export type PrincipalKind = z.infer<typeof principalKind>;

/**
 * A principal row (`/api/auth/principals`). `created_by` is the principal that created
 * this one, or `null` for the owner the setup door mints. `disabled` turns off every
 * credential the principal owns. `created_at` is an ISO-8601 instant.
 */
export const principal = openapi.principal;
export type Principal = z.infer<typeof principal>;

/**
 * A principal as the listing answers it (`GET /api/auth/principals` → `[]`): its row and
 * `role`, the one role it holds — the administrators' role where its policy is an
 * administrator's, else the role its policy was written from, else `null` (set directly).
 */
export const listedPrincipal = openapi.listedPrincipal;
export type ListedPrincipal = z.infer<typeof listedPrincipal>;

/** The principals listing (`GET /api/auth/principals`), each row with its `role`. */
export const principalList = openapi.principalListing;
export type PrincipalList = z.infer<typeof principalList>;

/** The delete result (`DELETE /api/auth/principals/{user_id}`). */
export const principalDeleted = openapi.principalDeleted;
export type PrincipalDeleted = z.infer<typeof principalDeleted>;

/** The delete's body: what becomes of the things the principal owns, `null` or absent where it owns none to decide on. */
export const principalDelete = openapi.principalDelete;
export type PrincipalDelete = z.input<typeof principalDelete>;

/** The names of one kind's things the principal owns; `noun` is the kind's word for several. */
export const ownedNames = openapi.ownedNames;
export type OwnedNames = z.infer<typeof ownedNames>;

/** One thing of the principal's that others use, with its holders; `noun` is the kind's word for one. */
export const usedThing = openapi.usedThing;
export type UsedThing = z.infer<typeof usedThing>;

/** What the principal's end would do (`GET /api/auth/principals/{user_id}/end`): what it owns, and what others use of it. */
export const principalEnd = openapi.principalEndView;
export type PrincipalEnd = z.infer<typeof principalEnd>;
