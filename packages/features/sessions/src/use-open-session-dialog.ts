/**
 * The one open dialog of whoever holds it: opened by its button, and while an agent is asked for.
 * Its opening ends the page's line.
 */
import { type RouteSearch, useOpenDialog, type WriteLineEnds } from '@tai42/studio-sdk';
import { useCallback, useEffect } from 'react';

interface SessionDialog {
  readonly kind: 'open';
}

export function useOpenSessionDialog(
  asked: RouteSearch<'agents'>['open'],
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
