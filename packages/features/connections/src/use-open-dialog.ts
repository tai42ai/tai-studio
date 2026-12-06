/**
 * The one dialog a view holds open. Each open is its own dialog object, and a close
 * names the dialog it closes: an act that ends after its dialog was closed leaves the
 * dialog opened since open. A failure of an act a dialog started has one seat at a
 * time: the dialog while it is still the one open, the view's once it is not.
 */
import { useCallback, useRef, useState } from 'react';

import type { ActEnd } from './use-connection-acts';

export function useOpenDialog<D extends object>(): {
  readonly dialog: D | null;
  readonly open: (dialog: D) => void;
  /** Close `dialog` where it is still the one open; whether it was. */
  readonly close: (dialog: D) => boolean;
  /** The view's `end` of an act `dialog` started: its failure reaches the view only once `dialog` is not the one open. */
  readonly endOfDialogAct: <R>(dialog: D, end: ActEnd<R>) => ActEnd<R>;
} {
  const [dialog, setDialog] = useState<D | null>(null);
  const openNow = useRef<D | null>(null);
  const open = useCallback((next: D): void => {
    openNow.current = next;
    setDialog(next);
  }, []);
  const close = useCallback((which: D): boolean => {
    if (openNow.current !== which) return false;
    openNow.current = null;
    setDialog(null);
    return true;
  }, []);
  const endOfDialogAct = useCallback(
    <R>(which: D, end: ActEnd<R>): ActEnd<R> => ({
      onDone: end.onDone,
      onFailed: (error) => {
        if (openNow.current !== which) end.onFailed(error);
      },
    }),
    [],
  );
  return { dialog, open, close, endOfDialogAct };
}
