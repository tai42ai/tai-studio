/** A confirm that makes one write: in flight on its confirm button, its refusal the dialog's line. */
import { ConfirmDialog, type ConfirmDialogProps } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

export interface ConfirmActProps extends Pick<
  ConfirmDialogProps,
  | 'title'
  | 'confirmLabel'
  | 'pendingLabel'
  | 'confirmVariant'
  | 'cancelLabel'
  | 'onClose'
  | 'children'
> {
  /** Rejects with its refusal; its caller closes the dialog once it is done. */
  readonly write: () => Promise<void>;
  /** What the refusal's report names as its scope. */
  readonly scope: string;
}

export function ConfirmAct({ write, scope, children, ...confirm }: ConfirmActProps): ReactNode {
  const [writing, setWriting] = useState(false);
  const [refusal, setRefusal] = useState<unknown>(null);

  const onConfirm = async (): Promise<void> => {
    setRefusal(null);
    setWriting(true);
    try {
      await write();
    } catch (error) {
      setRefusal(error);
    } finally {
      setWriting(false);
    }
  };

  return (
    <ConfirmDialog
      {...confirm}
      isPending={writing}
      failure={{ error: refusal, scope }}
      onConfirm={() => void onConfirm()}
    >
      <p style={{ margin: 0 }}>{children}</p>
    </ConfirmDialog>
  );
}
