/**
 * `CreatePrincipalDialog` — a dialog over the one {@link CreatePrincipalForm}: its title, the
 * line under it and the kind its opener fixes. A landed create is handed back, or the server's
 * text of one that did not finish, for its opener to close it; a refused one is shown in it and
 * told to its opener, which says it once the dialog is gone.
 */
import type { Principal } from '@tai42/api-client';
import type { ReactNode } from 'react';

import type { WriteLineEnds } from '../hooks/useWriteLine';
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
  /** Told the server's text where the principal was created and the create did not finish. */
  readonly onOwed: (text: string) => void;
  /** Told every refusal of the create. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function CreatePrincipalDialog({
  title,
  description,
  kind,
  roles,
  onCreated,
  onOwed,
  onFailed,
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
        onOwed={onOwed}
        onFailed={onFailed}
        onCancel={onClose}
      />
    </Dialog>
  );
}
