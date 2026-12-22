/**
 * The Sessions page's one open dialog: opened by the page's button, and by an address that names
 * an agent in `open`, for as long as it names it. A refusal that lands once its dialog left is
 * the page's to show, until the dialog opens again.
 */
import { type RouteSearch, useOpenDialog, useWriteLine } from '@tai42/studio-sdk';
import { useCallback, useEffect } from 'react';

interface SessionDialog {
  readonly kind: 'open';
}

export function useOpenSessionDialog(asked: RouteSearch<'sessions'>['open']) {
  const { open, close, ...dialogs } = useOpenDialog<SessionDialog>();
  const { ends, line: refusal } = useWriteLine(null);
  const { opened, failed } = ends;

  const openDialog = useCallback((): SessionDialog => {
    const next: SessionDialog = { kind: 'open' };
    opened();
    open(next);
    return next;
  }, [open, opened]);

  useEffect(() => {
    if (asked === undefined) return undefined;
    const asking = openDialog();
    return () => {
      close(asking);
    };
  }, [asked, openDialog, close]);

  return {
    ...dialogs,
    openDialog,
    close,
    /** The refusal that landed after its dialog left. */
    refusal,
    refuse: failed,
  };
}
