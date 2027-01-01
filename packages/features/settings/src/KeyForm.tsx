/**
 * The form of an API-key dialog, over the dialog's own fields: what refused the last submit, the
 * notice of a condition that failed its test, and the Cancel and submit buttons.
 */
import { Button, errorMessage, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { conditionWarningStyle, dialogActionsStyle, formStyle } from './api-keys-styles';

export function KeyForm({
  children,
  refusal,
  saveError,
  conditionTestFailed,
  submitLabel,
  pendingLabel,
  pending,
  cancelDisabled = false,
  onSubmit,
  onCancel,
}: {
  readonly children: ReactNode;
  /** Why the submit was refused before it was sent, or `null`. */
  readonly refusal: string | null;
  /** What the save failed with, or `null`. */
  readonly saveError: Error | null;
  readonly conditionTestFailed: boolean;
  readonly submitLabel: string;
  readonly pendingLabel: string;
  readonly pending: boolean;
  readonly cancelDisabled?: boolean;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  return (
    <>
      <div style={formStyle}>
        {children}
        {refusal !== null ? (
          <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
            {refusal}
          </p>
        ) : null}
        {saveError !== null ? <ErrorState message={errorMessage(saveError)} /> : null}
      </div>
      {conditionTestFailed ? (
        <p role="status" style={conditionWarningStyle}>
          The condition failed its last test. You can still save — the server re-validates the
          condition at enforcement.
        </p>
      ) : null}
      <div style={dialogActionsStyle}>
        <Button type="button" onClick={onCancel} disabled={cancelDisabled}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={onSubmit}
          pending={pending}
          pendingLabel={pendingLabel}
        >
          {submitLabel}
        </Button>
      </div>
    </>
  );
}
