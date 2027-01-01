/**
 * `SessionPicker` — picks one of the caller's sessions that have not ended from the
 * caller's-sessions read (`GET /api/sessions`) the host owns and hands in, each row
 * "<agent> v<version> · <state> · opened <when>", searched by its agent's name.
 * Presentational: it fetches nothing. With no open session it says so and links to the
 * Agents page, where a session opens; a failed opening read is its text with Retry, a failed
 * re-read the host's line.
 */
import type { ReactNode } from 'react';

import { errorMessage } from '../errors';
import { useNow } from '../hooks/useNow';
import { AppLink } from '../navigation/app-link';
import { type CallerSessionsRead, sessionHasEnded, sessionOptionLabel } from '../session-target';
import { useRegisterRefreshableRead } from './failed-refresh-notice';
import { Field } from './field';
import { ErrorState } from './primitives';
import { SearchableSelect } from './searchable-select';

/** The subset of the caller's-sessions read this picker reads; a TanStack query result satisfies it. */
export interface SessionListQuery extends CallerSessionsRead {
  readonly isPending: boolean;
  readonly isRefetchError: boolean;
}

export interface SessionPickerProps {
  readonly query: SessionListQuery;
  readonly value: string;
  readonly onValueChange: (sessionId: string) => void;
  /** The line under the picker: what reaching the session means on the host's record. */
  readonly description: string;
  /** The form's error for the target, or the server's refusal of the session. */
  readonly error?: string | undefined;
}

export function SessionPicker({
  query,
  value,
  onValueChange,
  description,
  error,
}: SessionPickerProps): ReactNode {
  useRegisterRefreshableRead(query);
  const now = useNow();
  if (query.isLoadingError) {
    return (
      <Field label="Session" description={description} group>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Field>
    );
  }
  const open = (query.data?.items ?? []).filter((session) => !sessionHasEnded(session, now));
  if (query.data !== undefined && open.length === 0) {
    return (
      <Field label="Session" description={description} error={error} group>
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
    <Field label="Session" description={description} error={error}>
      <SearchableSelect
        options={open.map((session) => ({ value: session.id, label: sessionOptionLabel(session) }))}
        value={value}
        onValueChange={onValueChange}
        placeholder={query.isPending ? 'Loading sessions…' : 'Select a session'}
        disabled={query.isPending}
        searchLabel="Search sessions by agent"
      />
    </Field>
  );
}
