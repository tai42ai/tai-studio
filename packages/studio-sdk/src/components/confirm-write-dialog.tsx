import type { ReactNode } from 'react';

import { ConfirmDialog, type ConfirmDialogProps } from './confirm-dialog';

/** The write a confirm runs; a TanStack mutation with no variables satisfies it. */
export interface ConfirmedWrite {
  readonly isPending: boolean;
  readonly error: unknown;
  readonly mutate: () => void;
}

export interface ConfirmWriteDialogProps extends Omit<
  ConfirmDialogProps,
  'isPending' | 'failure' | 'onConfirm'
> {
  readonly write: ConfirmedWrite;
  /** What the report of the write's failure names as its scope. */
  readonly scope: string;
}

/** A `ConfirmDialog` whose action is one write: its pending state and its failure are the write's. */
export function ConfirmWriteDialog({ write, scope, ...props }: ConfirmWriteDialogProps): ReactNode {
  return (
    <ConfirmDialog
      {...props}
      isPending={write.isPending}
      failure={{ error: write.error, scope }}
      onConfirm={() => {
        write.mutate();
      }}
    />
  );
}
