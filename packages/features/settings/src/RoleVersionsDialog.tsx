/**
 * The role VERSION-HISTORY dialog (keyed by role `name`), over the role versioning routes:
 *  - `GET /api/auth/roles/{name}/versions` feeds the panel (each row's `is_current`
 *    drives the "Current" badge; the body is the role's grant map + base tier);
 *  - the panel's Rollback confirm calls `POST /api/auth/roles/{name}/rollback`.
 *
 * Rollback invalidates BOTH this role's versions key AND the role list, so the
 * active version and the grant editor stay in sync.
 *
 * History is a READ surface; `readOnly` hides the per-row Rollback (the reserved
 * admin role has no editable history, so it is opened read-only).
 */
import { useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode } from 'react';

import { rolesKey, roleVersionsKey } from './keys';
import { historyOfRead } from './version-history';
import { VersionsDialog } from './VersionsDialog';

export function RoleVersionsDialog({
  name,
  readOnly = false,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly readOnly?: boolean;
  /** Told every refused rollback. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const versionsQuery = useQuery({
    queryKey: roleVersionsKey(name),
    queryFn: ({ signal }) => api.listRoleVersions(name, signal),
  });

  return (
    <VersionsDialog
      title={`Role versions — ${name}`}
      record={`role ${name}`}
      history={historyOfRead(versionsQuery, ({ versions }) => versions)}
      refreshReads={[versionsQuery]}
      emptyTitle="No role versions recorded"
      emptyDescription="This role has no version history yet."
      readOnly={readOnly}
      rollback={(version) => api.rollbackRole(name, version)}
      rollbackStales={[roleVersionsKey(name), rolesKey]}
      rollbackConfirmDescription="Rollback re-points this role immediately — every holder follows on their very next request."
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
