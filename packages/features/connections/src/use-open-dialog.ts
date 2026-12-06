/**
 * The one dialog a view holds open, held by the view that renders it, so it leaves
 * with that view. Each open is its own dialog: `key` keys its render, so an open over an
 * open dialog mounts a new one; a close names the dialog it closes, so an act that ends
 * after its dialog left leaves the dialog opened since open. A failure of an act a
 * dialog started has one seat at a time: the dialog while it is still the one open, the
 * view's once it is not — closed, replaced, or left with its view.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ActEnd } from './use-connection-acts';

export function useOpenDialog<D extends object>(): {
  readonly dialog: D | null;
  /** The open `dialog`'s identity, for its render's `key`. */
  readonly key: number;
  readonly open: (dialog: D) => void;
  /** Close `dialog` where it is still the one open; whether it was. */
  readonly close: (dialog: D) => boolean;
  /** The view's `end` of an act `dialog` started: its failure reaches the view only once `dialog` is not the one open. */
  readonly endOfDialogAct: <R>(dialog: D, end: ActEnd<R>) => ActEnd<R>;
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
  const endOfDialogAct = useCallback(
    <R>(which: D, end: ActEnd<R>): ActEnd<R> => ({
      onDone: end.onDone,
      onFailed: (error) => {
        if (openNow.current !== which) end.onFailed(error);
      },
    }),
    [],
  );
  return {
    dialog: opened?.dialog ?? null,
    key: opened?.key ?? 0,
    open,
    close,
    endOfDialogAct,
  };
}
