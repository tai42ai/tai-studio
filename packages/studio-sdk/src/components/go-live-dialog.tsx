/**
 * `GoLiveDialog` — the confirm that makes one version of a publication the live one. It shows a
 * refusal in itself, takes no close while the act runs and closes once it has landed. Mount it
 * only while open.
 */
import { type ReactNode, useState } from 'react';

import { ConfirmDialog } from './confirm-dialog';
import type { WriteFailureProps } from './write-failure';

const SCOPE = 'go live';

/** The page line of a refused go live of the publication `name`'s `version`. */
export function goLiveRefusalLine(
  error: unknown,
  name: string,
  version: number,
): Required<WriteFailureProps> {
  return { error, scope: SCOPE, about: `make v${String(version)} of publication ${name} live` };
}

export interface GoLiveDialogProps {
  readonly version: number;
  /** The publication's kind. */
  readonly kind: string;
  readonly goLive: () => Promise<unknown>;
  readonly onClose: () => void;
}

export function GoLiveDialog({ version, kind, goLive, onClose }: GoLiveDialogProps): ReactNode {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const name = `v${String(version)}`;

  const confirm = async (): Promise<void> => {
    setError(null);
    setIsPending(true);
    try {
      await goLive();
    } catch (refusal) {
      setError(refusal);
      setIsPending(false);
      return;
    }
    onClose();
  };

  return (
    <ConfirmDialog
      title={`Make ${name} live?`}
      confirmLabel="Go live"
      pendingLabel="Going live"
      confirmVariant="primary"
      cancelLabel="Keep it"
      cancelDisabled={isPending}
      isPending={isPending}
      failure={{ error, scope: SCOPE }}
      onConfirm={() => void confirm()}
      onClose={() => {
        if (!isPending) onClose();
      }}
    >
      <p>{`Visitors get ${name} from the next request; your tools, key and domain stay as they are.`}</p>
      {kind === 'app' ? <p>The app restarts on it, with its own start command and port.</p> : null}
    </ConfirmDialog>
  );
}
