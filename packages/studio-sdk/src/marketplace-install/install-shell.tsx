/**
 * The two frames an install form renders in: a dialog (the confirm shell) or a panel
 * in place (its own `<form>` with Cancel and the submit button), so a step can embed
 * the form without a dialog inside a dialog. The failure of the last call renders
 * inside the frame, read as a `WriteFailure`, and the frame stays open.
 */
import type { ReactNode, SyntheticEvent } from 'react';

import { ConfirmDialog } from '../components/confirm-dialog';
import { Button } from '../components/primitives';
import { WriteFailure, type WriteFailureProps } from '../components/write-failure';
import { FeatureDisabled, featureDisabledMessage, isFeatureDisabled } from '../feature-disabled';

export type InstallLayout = 'panel' | 'dialog';

/**
 * The muted note for a store-off refusal (an OFF feature is a state, not an error),
 * or `undefined` for any other value.
 */
export function storeOffNote(error: unknown): ReactNode {
  if (!isFeatureDisabled(error)) return undefined;
  return <FeatureDisabled feature="Marketplace installs" message={featureDisabledMessage(error)} />;
}

/** A failed call's surface: the store-off note, else the failure read as a `WriteFailure`. */
export function InstallFailure({ error, scope, about }: WriteFailureProps): ReactNode {
  return storeOffNote(error) ?? <WriteFailure error={error} scope={scope} about={about} />;
}

export interface InstallShellProps {
  readonly layout: InstallLayout;
  readonly title: string;
  readonly submitLabel: string;
  readonly pendingLabel: string;
  readonly isPending: boolean;
  /** The loud failure; `null` while there is none. */
  readonly error: unknown;
  /** The write the failure's report names as its scope. */
  readonly errorScope: string;
  /** A muted note that takes the failure slot and blocks the submit. */
  readonly disabledNote?: ReactNode;
  readonly submitDisabled?: boolean;
  readonly onSubmit: () => void;
  readonly onDismiss: () => void;
  readonly children: ReactNode;
}

export function InstallShell({
  layout,
  title,
  submitLabel,
  pendingLabel,
  isPending,
  error,
  errorScope,
  disabledNote,
  submitDisabled = false,
  onSubmit,
  onDismiss,
  children,
}: InstallShellProps): ReactNode {
  if (layout === 'dialog') {
    return (
      <ConfirmDialog
        title={title}
        confirmLabel={submitLabel}
        pendingLabel={pendingLabel}
        confirmVariant="primary"
        isPending={isPending}
        failure={{ error, scope: errorScope }}
        disabledNote={disabledNote}
        confirmDisabled={submitDisabled}
        onConfirm={onSubmit}
        onClose={onDismiss}
      >
        {children}
      </ConfirmDialog>
    );
  }
  const blocked =
    isPending || submitDisabled || (disabledNote !== undefined && disabledNote !== null);
  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!blocked) onSubmit();
  };
  return (
    <form aria-label={title} className="tai-stack tai-stack-3" onSubmit={handleSubmit}>
      {children}
      {disabledNote ?? (error != null ? <WriteFailure error={error} scope={errorScope} /> : null)}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onDismiss}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={blocked}
          pending={isPending}
          pendingLabel={pendingLabel}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
