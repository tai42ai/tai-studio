/**
 * The route form's Session target: a searchable picker over the caller's sessions
 * that have not ended (`GET /api/sessions`), each "<agent> v<version> · <state> ·
 * opened <when>", searched by its agent's name. With none, it says so and links to
 * the Agents page, where a session opens.
 */
import {
  AppLink,
  errorMessage,
  ErrorState,
  Field,
  SearchableSelect,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { callerSessionsKey } from './keys';
import { sessionHasEnded, sessionOptionLabel } from './session-target';

const SESSION_LINE =
  'Every message on this route reaches this session; each reply goes back to whoever sent the message.';

export interface SessionTargetPickerProps {
  readonly value: string;
  readonly onValueChange: (sessionId: string) => void;
  /** The form's error for the target, or the server's refusal of the session. */
  readonly error?: string | undefined;
}

export function SessionTargetPicker({
  value,
  onValueChange,
  error,
}: SessionTargetPickerProps): ReactNode {
  const api = useApi();
  const sessions = useQuery({
    queryKey: callerSessionsKey,
    queryFn: ({ signal }) => api.listSessions(signal),
  });
  useRegisterRefreshableRead(sessions);
  if (sessions.isLoadingError) {
    return (
      <Field label="Session" description={SESSION_LINE} group>
        <ErrorState
          message={errorMessage(sessions.error)}
          onRetry={() => void sessions.refetch()}
        />
      </Field>
    );
  }
  const now = Date.now();
  const open = (sessions.data?.items ?? []).filter((session) => !sessionHasEnded(session, now));
  if (sessions.data !== undefined && open.length === 0) {
    return (
      <Field label="Session" description={SESSION_LINE} error={error} group>
        <p className="tai-muted" style={{ margin: 0 }}>
          You have no open sessions. Open one from Agents first.{' '}
          <AppLink to="agents" className="tai-link">
            Agents
          </AppLink>
        </p>
      </Field>
    );
  }
  return (
    <Field label="Session" description={SESSION_LINE} error={error}>
      <SearchableSelect
        options={open.map((session) => ({ value: session.id, label: sessionOptionLabel(session) }))}
        value={value}
        onValueChange={onValueChange}
        placeholder={sessions.isPending ? 'Loading sessions…' : 'Select a session'}
        disabled={sessions.isPending}
        searchLabel="Search sessions by agent"
      />
    </Field>
  );
}
