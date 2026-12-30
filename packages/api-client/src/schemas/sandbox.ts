/** The sandbox identity with its resolved policy (`GET /api/sandbox`), and the sandbox profiles. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** `policy.egress` is the deployment's network ceiling; `tiers_enforced` the tiers the provider enforces. */
export const sandboxInfo = openapi.sandboxInfo;
export type SandboxInfo = z.infer<typeof sandboxInfo>;

/** One sandbox profile: the limits a sandbox made from it has, and whose it is. */
export const sandboxProfile = openapi.profileView;
export type SandboxProfile = z.infer<typeof sandboxProfile>;

/** The sandbox profiles in the caller's reach. */
export const sandboxProfileList = openapi.sandboxProfileListView;

/** A network tier a sandbox profile may set, its `network` when not `null`. */
export type SandboxNetworkTier = NonNullable<SandboxProfile['network']>;

/** The create's body: a limit absent or `null` is not set, `with` is whom the profile is shared with. */
export const sandboxProfileCreate = openapi.sandboxProfileCreate;
export type SandboxProfileCreate = z.input<typeof sandboxProfileCreate>;

/**
 * The edit's body: a field absent is kept. `null` clears `network`, `cpu`, `memory_mb` and
 * `disk_class`, and keeps `description` and `idle_seconds`.
 */
export const sandboxProfileEdit = openapi.sandboxProfileEdit;
export type SandboxProfileEdit = z.input<typeof sandboxProfileEdit>;

/** The delete's answer: the name of the profile deleted. */
export const sandboxProfileDeleted = openapi.sandboxProfileDeleted;
export type SandboxProfileDeleted = z.infer<typeof sandboxProfileDeleted>;
