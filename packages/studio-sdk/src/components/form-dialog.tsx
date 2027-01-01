/**
 * A modal whose body is a real `<form>`, so implicit submission gives Enter-in-a-field →
 * submit, along its two concerns: {@link DialogForm} is the form and its submit lifecycle,
 * rendered inside any open {@link Dialog}; {@link FormDialog} is the modal and the form
 * together. {@link useCloseOnce} is the latch every door to the close goes through.
 *
 * The contract: `onSubmit` may return a promise; the form closes (via `onClose`) only when
 * it RESOLVES. A rejection or synchronous throw keeps it open and renders the failure
 * through `WriteFailure`, so the operator can retry the filled fields.
 *
 * The caller owns mount/unmount: mount only while active, and any close gesture
 * (Cancel, Escape, overlay) calls `onClose`. `submitDisabled` blocks submission by
 * click AND by Enter — a disabled default button is not an implicit-submission target.
 * So does a field of the form holding work its value does not carry yet (an upload): the
 * button is then held, keeping the focus, and cancels the submission it would start.
 */
import { type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { FormReadyScope, useFormReadiness } from '../schema-form/form-readiness';
import { Dialog, type DialogProps } from './dialog';
import { Button } from './primitives';
import { WriteFailure } from './write-failure';

export interface DialogFormProps {
  /** The submit button's resting label (e.g. `Create scope`). */
  readonly submitLabel: string;
  /** The submit button's label while the action runs, shown with an ellipsis (e.g. `Creating`). */
  readonly pendingLabel: string;
  /**
   * The action the form performs. A returned promise is awaited: the form
   * closes only when it RESOLVES; a rejection (or a synchronous throw) keeps it
   * open and renders the failure loudly. A `void` return closes it at once.
   */
  readonly onSubmit: () => void | Promise<void>;
  /**
   * Called on Cancel and, where `closesOnSubmit`, on a successful submit. The form does not latch it: the
   * dialog around it passes the close {@link useCloseOnce} returns, shared with its
   * own dismiss.
   */
  readonly onClose: () => void;
  /** `false` where the dialog shows what the submit made in the form's place. */
  readonly closesOnSubmit?: boolean;
  /** Blocks submission by click and by Enter while incomplete (a disabled default button is not an implicit-submission target). */
  readonly submitDisabled?: boolean;
  readonly submitVariant?: 'primary' | 'danger';
  /** The Cancel button's label. */
  readonly cancelLabel?: string;
  /** Hold the Cancel button disabled, for a caller whose `onClose` takes no close meanwhile. */
  readonly cancelDisabled?: boolean;
  /** The write the failure's report names as its scope. */
  readonly errorScope: string;
  /** The form body — the caller's fields. */
  readonly children: ReactNode;
  /** Whether the form body itself shows this failure, so the dialog does not repeat it. */
  readonly failureShownInBody?: (error: unknown) => boolean;
}

export interface FormDialogProps extends DialogFormProps {
  readonly title: string;
  readonly description?: string;
  /**
   * Called on a close gesture (Cancel, Escape, overlay; none while `cancelDisabled`) and on
   * a successful submit — at most once per dialog lifecycle. A close landing mid-submit wins:
   * the later resolution does not fire a second `onClose`.
   */
  readonly onClose: () => void;
  /** The dialog's line noun for a failed re-read; see `Dialog`. */
  readonly refreshNoun?: DialogProps['refreshNoun'];
  /** The reads whose content the form shows; see `Dialog`. */
  readonly refreshReads?: DialogProps['refreshReads'];
}

/**
 * The close of one dialog lifecycle: the first call runs `onClose`, every later one does
 * nothing, so a close mid-submit wins over the submit's own.
 */
export function useCloseOnce(onClose: () => void): () => void {
  const closedRef = useRef(false);
  return () => {
    if (closedRef.current) return;
    closedRef.current = true;
    onClose();
  };
}

/** The form of an open dialog: its fields, its submit lifecycle and its actions row. */
export function DialogForm({
  submitLabel,
  pendingLabel,
  onSubmit,
  onClose,
  closesOnSubmit = true,
  submitDisabled = false,
  submitVariant = 'primary',
  cancelLabel = 'Cancel',
  cancelDisabled = false,
  errorScope,
  children,
  failureShownInBody,
}: DialogFormProps): ReactNode {
  const [isPending, setIsPending] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const readiness = useFormReadiness();
  // Guards the post-await branches once a close or the caller has unmounted the form.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    // React hands a submit up through the elements a form was drawn from, a dialog's portal
    // included: one of a form drawn inside is not this form's, and this one stops here.
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    // SPA: the form never navigates, so the default GET is prevented.
    event.preventDefault();
    // Also covers a programmatic `requestSubmit` and a second Enter mid-flight, so the
    // action fires at most once per run.
    if (isPending || submitDisabled || !readiness.ready) return;
    setSubmitError(null);
    setIsPending(true);
    // `Promise.resolve().then(onSubmit)` routes a synchronous throw into the rejection
    // path too, so a sync failure surfaces like an async one.
    Promise.resolve()
      .then(() => onSubmit())
      .then(
        () => {
          if (!mountedRef.current) return;
          setIsPending(false);
          if (closesOnSubmit) onClose();
        },
        (reason: unknown) => {
          if (!mountedRef.current) return;
          setIsPending(false);
          setSubmitError(reason);
        },
      );
  }

  return (
    <form onSubmit={handleSubmit}>
      <FormReadyScope value={readiness.hold}>{children}</FormReadyScope>
      {submitError != null && failureShownInBody?.(submitError) !== true ? (
        <WriteFailure error={submitError} scope={errorScope} />
      ) : null}
      <div className="tai-dialog-actions">
        <Button type="button" disabled={cancelDisabled} onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button
          type="submit"
          variant={submitVariant}
          disabled={submitDisabled}
          aria-disabled={!readiness.ready}
          pending={isPending}
          pendingLabel={pendingLabel}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** A modal that is one form: {@link Dialog} around {@link DialogForm}, closing at most once. */
export function FormDialog({
  title,
  description,
  onClose,
  cancelDisabled = false,
  refreshNoun,
  refreshReads,
  ...form
}: FormDialogProps): ReactNode {
  const close = useCloseOnce(onClose);
  return (
    <Dialog
      title={title}
      description={description}
      refreshNoun={refreshNoun}
      refreshReads={refreshReads}
      open
      onOpenChange={(next) => {
        // A close the caller does not take is not the one close of this lifecycle.
        if (!next && !cancelDisabled) close();
      }}
    >
      <DialogForm {...form} cancelDisabled={cancelDisabled} onClose={close} />
    </Dialog>
  );
}
