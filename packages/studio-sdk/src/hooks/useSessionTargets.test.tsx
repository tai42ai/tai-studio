/** A list's session targets: each owned row's read against the caller's sessions, the read registered. */
import type { SessionListing } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FailedRefreshBoundary } from '../components/failed-refresh-notice';
import type { TargetedRecord } from '../session-target';
import { type SessionsRead, useSessionTargets } from './useSessionTargets';

const listing: SessionListing = {
  items: [
    {
      id: 'ses-1',
      agent: 'assistant',
      agent_version: 3,
      state: 'idle',
      owner: 'u-test',
      opened_at: '2026-12-01T09:00:00Z',
      expires_at: '2999-01-01T00:00:00Z',
    },
  ],
  total: 1,
} as SessionListing;

function sessionsRead(overrides: Partial<SessionsRead> = {}): SessionsRead {
  return {
    data: listing,
    isLoadingError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve(undefined)),
    ...overrides,
  };
}

const ownedByCaller = (record: TargetedRecord): boolean => record.owner === 'u-test';

function Row({
  record,
  sessions,
}: {
  readonly record: TargetedRecord;
  readonly sessions: SessionsRead;
}): ReactNode {
  const targets = useSessionTargets(ownedByCaller, sessions);
  const view = targets.targetOf(record);
  return <p>{view === null ? 'none' : view.kind === 'own' ? view.label : 'not yours'}</p>;
}

describe('useSessionTargets', () => {
  it("reads an owned row's session against the caller's sessions", () => {
    render(
      <FailedRefreshBoundary noun="schedules">
        <Row
          record={{ target_kind: 'session', target_name: 'ses-1', owner: 'u-test' }}
          sessions={sessionsRead()}
        />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByText('assistant v3')).toBeInTheDocument();
  });

  it("registers the sessions read, so its failed re-read is the screen's line", () => {
    render(
      <FailedRefreshBoundary noun="schedules">
        <Row
          record={{ target_kind: 'session', target_name: 'ses-1', owner: 'u-test' }}
          sessions={sessionsRead({ isRefetchError: true, error: new Error('sessions down') })}
        />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('sessions down');
    expect(screen.getByText('assistant v3')).toBeInTheDocument();
  });
});
