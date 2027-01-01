/** The revoke confirm for a trigger link, its kill switch. */
import type { ReactNode } from 'react';

import { TRIGGER_LINKS_KEY_ROOT } from './keys';
import { RemoveByNameDialog, type RemoveDialogProps } from './RemoveByNameDialog';

export function RevokeTriggerLinkDialog(props: RemoveDialogProps): ReactNode {
  const { name } = props;
  return (
    <RemoveByNameDialog
      {...props}
      scope="revoke trigger link"
      title="Revoke trigger link"
      confirmLabel="Revoke link"
      pendingLabel="Revoking"
      listKeyRoot={TRIGGER_LINKS_KEY_ROOT}
      remove={(api) => api.deleteTriggerLink(name)}
    >
      <p style={{ margin: 0 }}>
        Revoke &ldquo;{name}&rdquo;? Its URL stops working immediately and cannot be restored — a
        new link means revoke and re-create.
      </p>
    </RemoveByNameDialog>
  );
}
