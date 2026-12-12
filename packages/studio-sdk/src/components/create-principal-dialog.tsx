/**
 * `CreatePrincipalDialog` — a dialog over the one {@link CreatePrincipalForm}: its title, the
 * line under it and the kind its opener fixes. A landed create closes it and is handed back.
 */
import type { Principal } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { type CreatedPrincipalKind, CreatePrincipalForm } from './create-principal-form';
import { Dialog } from './dialog';
import type { RolesRead } from './principal-action-menu';

export interface CreatePrincipalDialogProps {
  readonly title: string;
  /** The line under the title. */
  readonly description: string;
  readonly kind: CreatedPrincipalKind;
  readonly roles: RolesRead;
  readonly onCreated: (principal: Principal) => void;
  readonly onClose: () => void;
}

export function CreatePrincipalDialog({
  title,
  description,
  kind,
  roles,
  onCreated,
  onClose,
}: CreatePrincipalDialogProps): ReactNode {
  return (
    <Dialog
      title={title}
      description={description}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <CreatePrincipalForm
        kind={kind}
        label={title}
        roles={roles}
        onCreated={onCreated}
        onCancel={onClose}
      />
    </Dialog>
  );
}
