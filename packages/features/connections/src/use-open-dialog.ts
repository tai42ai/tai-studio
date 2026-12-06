/**
 * The one dialog a view holds open. Each open is its own dialog object, and a close
 * names the dialog it closes: an act that ends after its dialog was closed leaves the
 * dialog opened since open.
 */
import { useCallback, useRef, useState } from 'react';

export function useOpenDialog<D extends object>(): {
  readonly dialog: D | null;
  readonly open: (dialog: D) => void;
  /** Close `dialog` where it is still the one open; whether it was. */
  readonly close: (dialog: D) => boolean;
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
  return { dialog, open, close };
}
