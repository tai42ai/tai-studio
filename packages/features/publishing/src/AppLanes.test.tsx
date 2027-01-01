import type { PublicationApp, PublicationAppLane } from '@tai42/api-client';
import { FailedRefreshBoundary, formatTimestamp } from '@tai42/studio-sdk';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AppLanes } from './AppLanes';
import { renderWithProviders } from './test-utils';

const STARTED_AT = '2026-05-04T10:00:00Z';
const TIME = formatTimestamp(STARTED_AT);

const LIVE: PublicationAppLane = {
  state: 'up',
  version: 3,
  held_version: 3,
  held_profile: 'large',
  started_at: STARTED_AT,
  start_error: null,
  start_output: 'listening on 8000',
};
const NO_TEST: PublicationAppLane = {
  state: 'nothing published',
  version: null,
  held_version: null,
  held_profile: null,
  started_at: null,
  start_error: null,
  start_output: null,
};
const APP: PublicationApp = { live: LIVE, test: NO_TEST, sandbox_profile: 'large' };

function renderLanes(getPublicationApp: () => Promise<PublicationApp>) {
  return renderWithProviders(
    <FailedRefreshBoundary noun="the publication">
      <AppLanes name="status-page" />
    </FailedRefreshBoundary>,
    { client: { getPublicationApp } },
  );
}

const lane = (name: string) => screen.findByRole('group', { name });

describe('AppLanes', () => {
  it('reads the app by its name', async () => {
    const read = vi.fn(() => Promise.resolve(APP));
    renderLanes(read);
    await lane('Live:');
    expect(read).toHaveBeenCalledWith('status-page', expect.any(AbortSignal));
  });

  it('shows the live lane with its line and start output', async () => {
    renderLanes(() => Promise.resolve(APP));
    const live = await lane('Live:');
    expect(live).toHaveTextContent(`Live: Up since ${TIME}.`);
    expect(within(live).getByText('Start output')).toBeInTheDocument();
    expect(within(live).getByText('listening on 8000')).toBeInTheDocument();
  });

  it('says no test version stands, and draws no start output for it', async () => {
    renderLanes(() => Promise.resolve(APP));
    const test = await lane('Test:');
    expect(test).toHaveTextContent('Test: No test version.');
    expect(test).toHaveTextContent('The test copy is not counted in your limits.');
    expect(within(test).queryByText('Start output')).not.toBeInTheDocument();
  });

  it('says a live lane with no files has nothing published', async () => {
    renderLanes(() => Promise.resolve({ ...APP, live: NO_TEST }));
    expect(await lane('Live:')).toHaveTextContent('Live: Nothing published yet.');
  });

  it('holds each lane to the saved sandbox profile', async () => {
    const test: PublicationAppLane = { ...LIVE, version: 4, held_version: 4, start_output: '' };
    renderLanes(() => Promise.resolve({ live: LIVE, test, sandbox_profile: null }));
    expect(await lane('Live:')).toHaveTextContent(
      `Up on v3 since ${TIME}; the next visit restarts it.`,
    );
    expect(await lane('Test:')).toHaveTextContent(
      `Up on v4 since ${TIME}; the next visit restarts it.`,
    );
  });

  it('reads the lanes again on Refresh', async () => {
    const read = vi
      .fn<() => Promise<PublicationApp>>()
      .mockResolvedValueOnce({ ...APP, live: { ...LIVE, state: 'starting' } })
      .mockResolvedValue(APP);
    renderLanes(read);
    expect(await lane('Live:')).toHaveTextContent('Starting…');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(async () => {
      expect(await lane('Live:')).toHaveTextContent(`Up since ${TIME}.`);
    });
  });

  it('keeps the lanes when a refresh fails, and says so', async () => {
    const read = vi
      .fn<() => Promise<PublicationApp>>()
      .mockResolvedValueOnce(APP)
      .mockRejectedValue(new Error('the sandbox provider is down'));
    renderLanes(read);
    await lane('Live:');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('the sandbox provider is down');
    expect(await lane('Live:')).toHaveTextContent(`Up since ${TIME}.`);
  });

  it('shows a failed first read with a retry that reads again', async () => {
    const read = vi
      .fn<() => Promise<PublicationApp>>()
      .mockRejectedValueOnce(new Error('the sandbox provider is down'))
      .mockResolvedValue(APP);
    renderLanes(read);
    expect(await screen.findByText('the sandbox provider is down')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await lane('Live:')).toHaveTextContent(`Up since ${TIME}.`);
  });
});
