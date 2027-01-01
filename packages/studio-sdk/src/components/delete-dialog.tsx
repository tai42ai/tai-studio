import type { ReactNode } from 'react';

import { Dialog, type DialogProps } from './dialog';
import { Button } from './primitives';

export interface DeleteDialogProps extends Pick<
  DialogProps,
  'title' | 'description' | 'refreshReads' | 'children'
> {
  readonly onClose: () => void;
  readonly onDelete: () => void;
  /** Hold Delete disabled while the caller knows it cannot pass. */
  readonly disabled?: boolean;
  readonly pending: boolean;
  readonly pendingLabel: string;
}

/** An open dialog that asks before a delete: `children` over its Cancel and Delete buttons. */
export function DeleteDialog({
  children,
  onClose,
  onDelete,
  disabled,
  pending,
  pendingLabel,
  ...dialog
}: DeleteDialogProps): ReactNode {
  return (
    <Dialog
      {...dialog}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={onDelete}
            disabled={disabled}
            pending={pending}
            pendingLabel={pendingLabel}
          >
            Delete
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
