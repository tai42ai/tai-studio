/** The delete confirm for a registered hook. */
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT } from './keys';
import { RemoveByNameDialog, type RemoveDialogProps } from './RemoveByNameDialog';

export function DeleteHookDialog(props: RemoveDialogProps): ReactNode {
  const { name } = props;
  return (
    <RemoveByNameDialog
      {...props}
      scope="delete hook"
      title="Delete hook"
      confirmLabel="Delete hook"
      pendingLabel="Deleting"
      listKeyRoot={HOOKS_KEY_ROOT}
      remove={(api) => api.unregisterHook(name)}
    >
      <p style={{ margin: 0 }}>Unregister the hook &ldquo;{name}&rdquo;? This cannot be undone.</p>
    </RemoveByNameDialog>
  );
}
