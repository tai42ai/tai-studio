/** Access-policy validation, versioning and rollback sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import type { TemplatedText } from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/**
 * Body for the fail-closed jq guard (POST `/api/auth/validate-condition`). The guard
 * renders and compile-checks the authored `condition`. `sample_context` is a
 * `JqAuthContext`-shaped sample; when present the guard also evaluates the condition
 * against it and returns the boolean `result` (else `result` is `null`).
 */
export interface ValidateConditionBody {
  readonly condition: TemplatedText;
  readonly sample_context?: Record<string, unknown>;
}

export function policyClient(t: Transport) {
  const { req } = t;
  return {
    // The fail-closed jq guard: compiles (and, with `sample_context`, evaluates) a
    // condition without persisting anything, so a broken condition is caught at
    // author time instead of locking a key out at enforcement. A broken condition
    // is a 400 the transport throws — never a false-positive `ok`.
    validateCondition: (body: ValidateConditionBody) =>
      req(apiRoutes.post_api_auth_validate_condition.path, s.validateConditionResult, {
        method: 'POST',
        body,
      }),
    // The user's append-only policy version history (each row's `is_current`
    // derived from the active pointer). SECRET-ADJACENT — the body carries the raw
    // condition, so its fixtures are hand-authored.
    listPolicyVersions: (userId: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_auth_api_keys_user_id_policy_versions.path, {
          user_id: userId,
        }),
        s.policyVersionList,
        {
          signal,
        },
      ),
    // Re-point the enforced policy to a prior version; returns the re-pointed
    // active version. Enforcement follows on cache invalidation.
    rollbackPolicy: (userId: string, version: number) =>
      req(
        buildPath(apiRoutes.post_api_auth_api_keys_user_id_policy_rollback.path, {
          user_id: userId,
        }),
        s.policyRollback,
        {
          method: 'POST',
          body: { version },
        },
      ),
  };
}
