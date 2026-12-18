/**
 * The Sessions page's one open dialog: opened by the page's button, and by an address that names
 * an agent in `open`, for as long as it names it. A refusal that lands once its dialog left is
 * the page's to show, until the dialog opens again.
 */
import { type RouteSearch, useOpenDialog } from '@tai42/studio-sdk';
import { useCallback, useEffect, useState } from 'react';

interface SessionDialog {
  readonly kind: 'open';
}

export function useOpenSessionDialog(asked: RouteSearch<'sessions'>['open']) {
  const { open, close, ...dialogs } = useOpenDialog<SessionDialog>();
  const [refusal, setRefusal] = useState<{ readonly error: unknown } | null>(null);

  const openDialog = useCallback((): SessionDialog => {
    const next: SessionDialog = { kind: 'open' };
    setRefusal(null);
    open(next);
    return next;
  }, [open]);

  useEffect(() => {
    if (asked === undefined) return undefined;
    const opened = openDialog();
    return () => {
      close(opened);
    };
  }, [asked, openDialog, close]);

  return {
    ...dialogs,
    openDialog,
    close,
    /** The refusal that landed after its dialog left. */
    refusal,
    refuse: (error: unknown): void => {
      setRefusal({ error });
    },
  };
}
