import { useCallback, useEffect, useRef, useState } from 'react';

import type { WriteLineEnds } from './useWriteLine';

/** Told how an act ended without going through, `failure` saying how. */
export interface ActFailure<F> {
  readonly onFailed: (failure: F) => void;
}

/** Told how an act ended: it went through with `result`, or it was refused, `failure` saying how. */
export interface ActEnd<R, F = unknown> extends ActFailure<F> {
  readonly onDone: (result: R) => void;
}

/**
 * The one dialog a view holds open, held by the view that renders it, so it leaves
 * with that view. Each open is its own dialog: `key` keys its render, so an open over an
 * open dialog mounts a new one; a close names the dialog it closes, so an act that ends
 * after its dialog left leaves the dialog opened since open. A failure of an act a
 * dialog started has one seat at a time: the dialog while it is still the one open, the
 * view's once it is not — closed, replaced, or left with its view. The view's `onFailed`
 * needs a seat that outlives the component rendering the dialog: the screen's.
 */
export function useOpenDialog<D extends object>(): {
  readonly dialog: D | null;
  /** The open `dialog`'s identity, for its render's `key`. */
  readonly key: number;
  readonly open: (dialog: D) => void;
  /** Close `dialog` where it is still the one open; whether it was. */
  readonly close: (dialog: D) => boolean;
  /** The view's `onFailed` of an act `dialog` started, run only once `dialog` is not the one open. */
  readonly failureOfDialogAct: <F>(
    dialog: D,
    onFailed: (failure: F) => void,
  ) => (failure: F) => void;
  /** The view's `end` of an act `dialog` started, its failure held back as {@link failureOfDialogAct} holds it. */
  readonly endOfDialogAct: <R, F = unknown>(dialog: D, end: ActEnd<R, F>) => ActEnd<R, F>;
} {
  const [opened, setOpened] = useState<{ readonly key: number; readonly dialog: D } | null>(null);
  const openNow = useRef<D | null>(null);
  const opens = useRef(0);
  useEffect(
    () => () => {
      openNow.current = null;
    },
    [],
  );
  const open = useCallback((next: D): void => {
    openNow.current = next;
    opens.current += 1;
    setOpened({ key: opens.current, dialog: next });
  }, []);
  const close = useCallback((which: D): boolean => {
    if (openNow.current !== which) return false;
    openNow.current = null;
    setOpened(null);
    return true;
  }, []);
  const failureOfDialogAct = useCallback(
    <F>(which: D, onFailed: (failure: F) => void) =>
      (failure: F): void => {
        if (openNow.current !== which) onFailed(failure);
      },
    [],
  );
  const endOfDialogAct = useCallback(
    <R, F>(which: D, end: ActEnd<R, F>): ActEnd<R, F> => ({
      onDone: end.onDone,
      onFailed: failureOfDialogAct(which, end.onFailed),
    }),
    [failureOfDialogAct],
  );
  return {
    dialog: opened?.dialog ?? null,
    key: opened?.key ?? 0,
    open,
    close,
    failureOfDialogAct,
    endOfDialogAct,
  };
}

/** What a view's {@link useOpenDialog} holds. */
export type OpenDialog<D extends object> = ReturnType<typeof useOpenDialog<D>>;

/** The dialog a view holds open, with the two ends its render is given. */
export interface HeldDialog<D, F = Parameters<WriteLineEnds['failed']>[0]> {
  readonly dialog: D;
  /** The dialog's identity, for its render's `key`. */
  readonly key: number;
  readonly onFailed: (failure: F) => void;
  /** Closes the dialog; whether it was still the one open. */
  readonly onClose: () => boolean;
}

/** The dialog `dialogs` holds open and its ends, or `null`; `failed` is the view's own seat of a failure. */
export function heldDialog<D extends object, F>(
  {
    dialog,
    key,
    close,
    failureOfDialogAct,
  }: Pick<OpenDialog<D>, 'dialog' | 'key' | 'close' | 'failureOfDialogAct'>,
  failed: (failure: F) => void,
): HeldDialog<D, F> | null {
  if (dialog === null) return null;
  return {
    dialog,
    key,
    onClose: () => close(dialog),
    onFailed: failureOfDialogAct(dialog, failed),
  };
}
