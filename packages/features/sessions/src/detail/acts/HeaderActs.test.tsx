/** The header's acts: which each state and grant offers, the stop, and the lines under the header. */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { agentVersion, sessionsProjection } from '../../test-utils';
import { type ActsApi, actsApi, renderActs } from './test-utils';

let api: ActsApi;
beforeEach(() => {
  api = actsApi();
});

const header = () => within(screen.getByTestId('header'));
const lines = () => screen.getByTestId('lines');
const button = (name: string) => screen.getByRole('button', { name });
const names = () =>
  header()
    .queryAllByRole('button')
    .map((each) => each.textContent);

describe('the acts offered', () => {
  const rest = ['Fork…', 'Move to version…', 'Close…'];
  it.each([
    ['opening', ['Fork…', 'Close…'], true, true],
    ['idle', rest, true, true],
    ['running', ['Stop', ...rest], true, true],
    ['waiting', ['Stop', ...rest], true, true],
    ['failed', rest, true, true],
    ['expired', ['Fork…', 'Close…'], true, false],
    ['closing', [], false, false],
    ['closed', [], false, false],
  ] as const)('in %s are %j', async (state, offered, forks, rewinds) => {
    const closed_at = state === 'closed' ? '2026-12-02T09:00:00Z' : null;
    renderActs({ api, session: { state, closed_at } });
    await settleReads();
    expect(names()).toEqual(offered);
    expect(screen.queryByRole('button', { name: 'Fork from here' }) !== null).toBe(forks);
    expect(screen.queryByRole('button', { name: 'Rewind to here' }) !== null).toBe(rewinds);
    expect(screen.queryByRole('button', { name: 'Force at the row' }) !== null).toBe(forks);
  });

  it("are those the caller's grant reaches", async () => {
    const projection = {
      ...sessionsProjection(),
      routes: [{ path: '/api/sessions/{session_id}/close', methods: ['POST'] }],
    };
    renderActs({ api, projection, session: { state: 'running' } });
    await settleReads();
    expect(names()).toEqual(['Close…']);
    expect(screen.queryByRole('button', { name: 'Fork from here' })).toBeNull();
  });
});

describe('Move to version…', () => {
  it('is absent while the versions load and where there is no other', async () => {
    const versions = deferred<unknown>();
    api.listAgentVersions.mockReturnValue(versions.promise);
    renderActs({ api });
    await settleReads();
    expect(names()).toEqual(['Fork…', 'Close…']);
    await act(async () => {
      versions.resolve([agentVersion(3, { active: true })]);
      await versions.promise;
    });
    await settleReads();
    expect(names()).toEqual(['Fork…', 'Close…']);
  });

  it('is disabled with the reason and Retry where the versions fail to open', async () => {
    api.listAgentVersions.mockRejectedValueOnce(new ApiError('versions are away', 503));
    const { user } = renderActs({ api });
    expect(
      await screen.findByText('Versions could not be loaded: versions are away'),
    ).toBeVisible();
    expect(button('Move to version…')).toBeDisabled();
    await user.click(button('Retry'));
    await waitFor(() => {
      expect(button('Move to version…')).toBeEnabled();
    });
    expect(lines()).toBeEmptyDOMElement();
    expect(document.body).not.toHaveFocus();
  });

  it('says nothing of the versions where the state takes no move', async () => {
    api.listAgentVersions.mockRejectedValue(new ApiError('versions are away', 503));
    renderActs({ api, session: { state: 'opening' } });
    await settleReads();
    expect(names()).toEqual(['Fork…', 'Close…']);
    expect(lines()).toBeEmptyDOMElement();
  });
});

describe('Stop', () => {
  it('writes the stop once, its in-flight word on it, and leaves with the turn', async () => {
    const answer = deferred<unknown>();
    api.stopSession.mockReturnValue(answer.promise);
    const { user, become } = renderActs({ api, session: { state: 'running' } });
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    const stopping = button('Stopping…');
    expect(stopping).toHaveFocus();
    await user.click(stopping);
    expect(api.stopSession.mock.calls).toEqual([['ses-1']]);
    await act(async () => {
      answer.resolve({ turn: 2 });
      await answer.promise;
    });
    expect(button('Stop')).toBeEnabled();
    become({ state: 'idle' });
    await settleReads();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(screen.getByTestId('header')).toHaveFocus();
  });

  it('shows its refusal under the header until the next act', async () => {
    api.stopSession.mockRejectedValueOnce(new ApiError('no turn is running or waiting', 409));
    const { user } = renderActs({ api, session: { state: 'running' } });
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    const line = await within(lines()).findByRole('alert');
    expect(line).toHaveTextContent(/^no turn is running or waiting$/);
    expect(line).toHaveClass('tai-status-err');
    await user.click(button('Force at the row'));
    expect(lines()).toBeEmptyDOMElement();
  });
});
