/**
 * The policy VERSION-HISTORY dialog for one API key (keyed by `user_id`), over the
 * access-control policy routes:
 *  - `GET /api/auth/api-keys/{user_id}/policy/versions` feeds the panel (each row's
 *    `is_current` drives the "Current" badge);
 *  - the panel's Rollback confirm calls
 *    `POST /api/auth/api-keys/{user_id}/policy/rollback`.
 *
 * Rollback invalidates BOTH this user's policy-versions key AND the tokens-payload
 * query, so the list's active version and the key table stay in sync.
 *
 * The API keys tab opens History only for a caller whose projection covers the
 * versions read; `readOnly` hides the per-row Rollback (the mutation). A 404 (the user has no policy
 * history) is the honest EMPTY state, distinguished from a real load failure by
 * `ApiError.status === 404`; any other error stays a loud `ErrorState`.
 */
import { ApiError } from '@tai42/api-client';
import { useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode } from 'react';

import { policyVersionsKey, tokensPayloadKey } from './keys';
import { historyOfRead } from './version-history';
import { VersionsDialog } from './VersionsDialog';

export function PolicyVersionsDialog({
  userId,
  readOnly = false,
  onFailed,
  onClose,
}: {
  readonly userId: string;
  readonly readOnly?: boolean;
  /** Told every refused rollback. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const versionsQuery = useQuery({
    queryKey: policyVersionsKey(userId),
    queryFn: ({ signal }) => api.listPolicyVersions(userId, signal),
  });
  const { error } = versionsQuery;
  const noHistory = versionsQuery.isError && error instanceof ApiError && error.status === 404;

  return (
    <VersionsDialog
      title={`Policy versions — ${userId}`}
      record={`the policy of ${userId}`}
      history={
        noHistory
          ? { status: 'read', entries: [] }
          : historyOfRead(versionsQuery, (versions) => versions)
      }
      refreshReads={noHistory ? [] : [versionsQuery]}
      emptyTitle="No policy versions recorded"
      emptyDescription="This key has no policy history yet."
      readOnly={readOnly}
      rollback={(version) => api.rollbackPolicy(userId, version)}
      rollbackStales={[policyVersionsKey(userId), tokensPayloadKey]}
      rollbackConfirmDescription="Rollback re-points access-control enforcement immediately — the selected version is live on the very next request."
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
