/** Member, invite, directory and member-action schemas for the generic Members view. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/**
 * Where a declared member action renders: a page-level button, a member-row menu
 * item, or an invite-row menu item. A provider classifies each of its own actions
 * into one of these three places; Studio only joins by `scope`, never reads the
 * provider's meaning behind it.
 */
export const memberActionScope = openapi.memberActionDescriptor.shape.scope;
export type MemberActionScope = z.infer<typeof memberActionScope>;

/**
 * One platform principal a person holds (`GET /api/auth/members` →
 * `members[].principals[]`). `user_id` is the platform principal id; `display_name` and
 * `disabled` are taken from that principal's own record (the store the principals listing
 * reads) and `role` is the role it holds, joined from its own policy record — all never
 * from a provider. `role` is `null` when the principal's policy was not written from a role
 * template.
 */
export const memberPrincipalState = openapi.memberPrincipalState;
export type MemberPrincipalState = z.infer<typeof memberPrincipalState>;

/**
 * One person, as the directory door returns them (`GET /api/auth/members` →
 * `members[]`): an accounts provider's member, or a `human` principal no provider lists
 * — its own person, held by the platform, whose row has `id` its principal id, `email`,
 * `handle` and `provider_name` `null` and no `action_keys`. A member's `id` is the
 * provider's stable handle for the person (a list key, not shown). `email` is the sign-in identity; `role` is the
 * one role name every principal holds (the NAME only — the role definition is read
 * from the role listing), or `null` when there is no single name: every principal's
 * access was set directly, or the principals hold different roles
 * (`principals[].role` carries each one's own). `principals` carries each principal's
 * platform-joined state; `disabled` is derived True only when EVERY principal is disabled, so a
 * person with any enabled principal still reads active while the per-principal truth
 * stays visible. `principals` is empty for a member the platform holds no principal of:
 * nobody can sign in as that member, `disabled` is true and `role` is `null`. `handle`
 * routes an invoke back to the producing provider and pins this row; `action_keys` are the
 * opaque catalog keys of the actions applicable to it — Studio joins and echoes both, never
 * parses them. `provider_name` is the owning accounts provider's declared display name, shown
 * on the row so rows of different providers read apart. `created_at` is an ISO-8601 instant.
 */
export const memberRow = openapi.memberRow;
export type MemberRow = z.infer<typeof memberRow>;

/**
 * One outstanding invitation an accounts provider holds, as the directory door
 * returns them (`GET /api/auth/members` → `invites[]`). `id` is the provider's
 * stable handle for the invited person; `email` is the invited address; `role` names
 * the platform role they will hold (name only, or `null` when not from a role template). It
 * carries no principal state. `handle` and `action_keys` are the opaque routing tokens (see
 * {@link memberRow}).
 * `provider_name` is the owning accounts provider's declared display name, shown on
 * the row so rows of different providers read apart. `created_at` and `expires_at`
 * are ISO-8601 instants.
 */
export const inviteRow = openapi.inviteRow;
export type InviteRow = z.infer<typeof inviteRow>;

/**
 * The deployment-wide directory (`GET /api/auth/members`): every person — each accounts
 * provider's people, then each `human` principal no provider lists — and every
 * provider's outstanding invitations, aggregated and platform-joined by the backend into
 * one view so a generic Members screen renders without knowing how each person is
 * provisioned.
 */
export const memberDirectory = openapi.memberDirectory;
export type MemberDirectory = z.infer<typeof memberDirectory>;

/**
 * One declared member action, serialized for the catalog (`GET
 * /api/auth/member-actions` → `actions[]`). `key` is the opaque catalog key a caller
 * joins and echoes, never parses. `label` is the resolved wording. `provider_name` is
 * the owning accounts provider's declared display name. `scope` places the action;
 * `destructive` asks for a confirm before invoking. `ends_account` is `member` where the
 * action ends the row's every principal, the name of the input field whose value is the one
 * principal it ends, or `null` where it ends none. `input_schema` and `result_schema`
 * are the declared models' JSON Schema — a caller renders an input form and a
 * read-only result view from them generically, with no provider field name known to
 * Studio but the one `ends_account` gives.
 */
export const memberActionDescriptor = openapi.memberActionDescriptor;
export type MemberActionDescriptor = z.infer<typeof memberActionDescriptor>;

/**
 * Every declared member action across the registered accounts providers (`GET
 * /api/auth/member-actions`). ADMIN-ONLY (`secret`) — a non-admin projection never
 * reaches the route, exactly as the members listing.
 */
export const memberActionCatalog = openapi.memberActionCatalog;
export type MemberActionCatalog = z.infer<typeof memberActionCatalog>;

/**
 * The invoke-door result (`POST /api/auth/member-actions/invoke`): the provider's
 * result-model dump, carried opaquely. `result` is rendered through the action's
 * `result_schema`; Studio reads no field of it by name.
 */
export const invokeMemberActionResult = openapi.invokeMemberActionResult;
export type InvokeMemberActionResult = z.infer<typeof invokeMemberActionResult>;
