/** The sandbox identity and its resolved policy (`GET /api/sandbox`). */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** `policy.egress` is the deployment's network ceiling; `tiers_enforced` the tiers the provider enforces. */
export const sandboxInfo = openapi.sandboxInfo;
export type SandboxInfo = z.infer<typeof sandboxInfo>;
