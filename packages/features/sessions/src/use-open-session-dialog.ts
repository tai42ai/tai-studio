/**
 * The Sessions page's one open dialog: opened by the page's button, and by an address that names
 * an agent in `open`, for as long as it names it. Its opening ends the page's line.
 */
import { type RouteSearch, useOpenDialog, type WriteLineEnds } from '@tai42/studio-sdk';
import { useCallback, useEffect } from 'react';

interface SessionDialog {
  readonly kind: 'open';
}

export function useOpenSessionDialog(
  asked: RouteSearch<'sessions'>['open'],
  { opened }: Pick<WriteLineEnds, 'opened'>,
) {
  const { open, close, ...dialogs } = useOpenDialog<SessionDialog>();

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
  };
}
