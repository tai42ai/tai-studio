/**
 * The "Open a session" dialog: an agent, one of its versions and whether the session keeps
 * running between turns. `?open=<agent>` opens it on that agent; closing it takes `open` out of
 * the address, and an opened session is moved to as the reader's own step.
 */
import type { schemas } from '@tai42/api-client';
import { FormDialog, type RouteSearch, useApi, useAppNavigate } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useRef } from 'react';

import { AgentField } from './AgentField';
import { KeepRunningField } from './KeepRunningField';
import { readAgainAfterSessionWrite } from './session-reads';
import { useOpenSessionForm } from './use-open-session-form';
import { VersionField } from './VersionField';

export interface OpenSessionDialogProps {
  readonly search: RouteSearch<'sessions'>;
  /** Called once, on any close gesture and after an open. */
  readonly onClose: () => void;
  /** Told a refused open; the dialog shows it itself while it is on screen. */
  readonly onFailed: (error: unknown) => void;
}

export function OpenSessionDialog({
  search,
  onClose,
  onFailed,
}: OpenSessionDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();
  const form = useOpenSessionForm(search.open);
  const opened = useRef<schemas.Session | null>(null);
  const open = useMutation({
    mutationFn: () => api.openSession(form.body),
    onSuccess: () => {
      void readAgainAfterSessionWrite(queryClient);
    },
    onError: onFailed,
  });

  const close = (): void => {
    // Before the move to the session, so Back from it returns to the list without the dialog.
    if (search.open !== undefined) {
      const { open: _open, ...rest } = search;
      navigate('sessions', rest, { replace: true });
    }
    if (opened.current !== null) navigate('sessions', { session: opened.current.id });
    onClose();
  };

  return (
    <FormDialog
      title="Open a session"
      submitLabel="Open"
      pendingLabel="Opening"
      errorScope="open a session"
      submitDisabled={form.agent === ''}
      refreshNoun="agents"
      refreshReads={form.refreshReads}
      onSubmit={async () => {
        opened.current = await open.mutateAsync();
      }}
      onClose={close}
    >
      <div className="tai-stack">
        <AgentField
          agents={form.agents}
          asked={search.open}
          value={form.agent}
          onChange={form.chooseAgent}
        />
        {form.agent === '' ? null : (
          <VersionField
            versions={form.versions}
            value={form.version}
            onChange={form.chooseVersion}
          />
        )}
        <KeepRunningField
          value={form.keepRunning}
          onChange={form.setKeepRunning}
          versionRead={form.versionRead}
        />
      </div>
    </FormDialog>
  );
}
