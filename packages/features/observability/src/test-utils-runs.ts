/**
 * The runs index's rows and the client the runs tab's tests read them through.
 */
import type { Run } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { type Mock, vi } from 'vitest';

import type { StubApiClient } from './test-utils';

/** A row the caller reads whole: its own run. */
export function ownRun(runId: string, traceId: string | null): Run {
  return {
    runId,
    kind: 'tool',
    door: 'api:tools',
    principal: 'alice',
    key: 'key-1',
    tool: 'summarize',
    preset: 'nightly',
    version: 2,
    outcome: 'success',
    error: null,
    startedAt: '2026-01-01T00:00:00Z',
    endedAt: '2026-01-01T00:00:01.500Z',
    costUsd: 0.1,
    inputTokens: 100,
    outputTokens: 20,
    traceId,
    session: null,
    turn: null,
    interactionId: null,
    attempts: [
      { known: false, raw: { outcome: 'error' } },
      { known: true, entry: { attempt: 2, outcome: 'success' } },
    ],
    calls: [],
    connections: [{ known: true, entry: { connection_id: 'c1', shared: false } }],
    resumedInteractions: null,
  };
}

/** Another principal's row: its facts alone, as the index serves it to this caller. */
export function factsRun(): Run {
  return {
    runId: null,
    kind: 'turn',
    door: 'api:sessions',
    principal: null,
    key: null,
    tool: null,
    preset: 'shared-preset',
    version: null,
    outcome: 'parked',
    error: null,
    startedAt: '2026-01-01T00:05:00Z',
    endedAt: null,
    costUsd: 0.02,
    inputTokens: 10,
    outputTokens: null,
    traceId: null,
    session: null,
    turn: null,
    interactionId: null,
    attempts: null,
    calls: null,
    connections: null,
    resumedInteractions: null,
  };
}

/** A listing of one page. */
export function onePage(items: Run[]): Mock {
  return vi.fn().mockResolvedValue({ items, next_cursor: null });
}

/** The runs tab's client: the Preset filter's read, with no preset, and the reads given. */
export function runsClient(reads: StubApiClient): StubApiClient {
  return { listPresets: vi.fn().mockResolvedValue([]), ...reads };
}

/** Chooses `option` in the filter named `field`, leaving it unapplied. */
export async function chooseFilter(user: UserEvent, field: string, option: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/**
 * Silences a download's anchor click: jsdom would otherwise log "Not implemented:
 * navigation" for it, drowning real failures.
 */
export function stubAnchorDownload(): void {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
}
