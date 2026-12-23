/**
 * Adding a schedule under the caller's grant: "Add schedule" is offered to a session that reaches
 * the create route, and one line under the header stands in its place for one that only reads.
 */
import { ApiError, apiRoutes, type ScheduleListRow } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SchedulingPage } from './SchedulingPage';
import { keySessionProjection, makeClient, renderWithProviders, schedule } from './test-utils';

const OUTSIDE = 'Adding a schedule is outside your access — it needs write access to schedules.';

function renderPage(method: 'GET' | 'POST', schedules: readonly ScheduleListRow[]) {
  renderWithProviders(<SchedulingPage search={{}} />, {
    client: makeClient({
      listSchedules: vi.fn().mockResolvedValue(schedules),
      getServerDateTime: vi.fn().mockRejectedValue(new ApiError('no server time', 501)),
    }),
    projection: keySessionProjection({
      routes: [{ path: apiRoutes.post_api_schedules.path, methods: [method] }],
    }),
  });
}

describe('Add schedule', () => {
  it('a reader sees the schedules and the line, with no Add schedule', async () => {
    renderPage('GET', [schedule({ name: 'nightly-report' })]);
    expect(await screen.findByText('nightly-report')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add schedule' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('a reader of an empty list is not invited to add one', async () => {
    renderPage('GET', []);
    expect(await screen.findByText('No schedules yet')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByText(/^Add a schedule/)).toBeNull();
  });

  it('a session admitting the create route is offered it', async () => {
    renderPage('POST', []);
    expect(await screen.findByRole('button', { name: 'Add schedule' })).toBeInTheDocument();
    expect(await screen.findByText(/^Add a schedule to reach/)).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });
});
