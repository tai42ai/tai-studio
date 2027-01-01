/** Each act's dialog: its words, the body it writes, its refusal, and what follows its answer. */
import { ApiConflictError, ApiError } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow, settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { agentVersion, makeSession } from '../../test-utils';
import { sessionFrame } from '../fold/test-utils';
import { type ActsApi, actsApi, type ActsView, renderActs } from './test-utils';

let api: ActsApi;
beforeEach(() => {
  api = actsApi();
});

const TURN_RUNS = 'a turn is running; close with force to stop it';
const closeRefusal = () =>
  new ApiConflictError(TURN_RUNS, { error: TURN_RUNS, code: 'close_refused' }, 'close_refused');

const dialog = () => screen.getByRole('dialog');
const inDialog = (name: string) => within(dialog()).getByRole('button', { name });
/** A control of the page, which an open dialog hides from the accessibility tree. */
const onPage = (name: string) => screen.getByRole('button', { name, hidden: true });

async function openAct(view: ActsView, name: string): Promise<void> {
  await view.user.click(await screen.findByRole('button', { name }));
}
const gone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

describe.each([
  [
    'Fork…',
    'Open a new session of writer from this conversation as it stands? It starts with the whole conversation and a copy of this workspace. This session is not changed.',
    {},
  ],
  [
    'Fork from here',
    'Open a new session of writer from before turn 2? It starts with this conversation up to that point and a copy of this workspace. This session is not changed.',
    { turn: 2 },
  ],
])('%s', (opener, body, sent) => {
  it('confirms in its words, writes its point and moves to the new session', async () => {
    const answer = deferred<unknown>();
    api.forkSession.mockReturnValue(answer.promise);
    const view = renderActs({ api });
    await openAct(view, opener);
    expect(dialog()).toHaveAccessibleName('Fork session');
    expect(within(dialog()).getByText(body)).toBeVisible();
    expect(inDialog('Cancel')).toBeEnabled();
    await view.user.click(inDialog('Fork'));
    expect(inDialog('Forking…')).toHaveFocus();
    expect(api.forkSession.mock.calls).toEqual([['ses-1', sent]]);
    await act(async () => {
      answer.resolve(makeSession({ id: 'ses-9', state: 'opening' }));
      await answer.promise;
    });
    await gone();
    expect(view.navigate.mock.calls).toEqual([['agents', { tab: 'sessions', session: 'ses-9' }]]);
  });

  it('keeps the dialog with the refusal of a fork past its window', async () => {
    const refusal = "session ses-1 cannot be forked: its kind's state of it ended at 2026-12-10";
    api.forkSession.mockRejectedValueOnce(new ApiError(refusal, 409));
    const view = renderActs({
      api,
      session: {
        state: 'expired',
        removal_at: '2026-12-20T09:00:00Z',
        kind_state_until: '2026-12-10T09:00:00Z',
      },
    });
    await openAct(view, opener);
    const until = formatTimestamp('2026-12-10T09:00:00Z');
    expect(
      within(dialog()).getByText(
        `${body} This session has expired: it can be forked until ${until}.`,
      ),
    ).toBeVisible();
    await view.user.click(inDialog('Fork'));
    expect(await within(dialog()).findByText(refusal)).toBeVisible();
    expect(view.navigate).not.toHaveBeenCalled();
    await view.user.click(inDialog('Fork'));
    await gone();
    expect(view.navigate).toHaveBeenCalledTimes(1);
  });
});

describe('a dialog left while its write is in flight', () => {
  it("shows the refusal under the header, the write's own place being gone", async () => {
    const answer = deferred<unknown>();
    api.forkSession.mockReturnValue(answer.promise);
    const view = renderActs({ api });
    await openAct(view, 'Fork…');
    await view.user.click(inDialog('Fork'));
    await view.user.keyboard('{Escape}');
    await gone();
    await act(async () => {
      answer.reject(new ApiError('a turn is running', 409));
      await expect(answer.promise).rejects.toThrow();
    });
    expect(within(screen.getByTestId('lines')).getByRole('alert')).toHaveTextContent(
      /^a turn is running$/,
    );
  });

  it('does not move the person to the fork it made', async () => {
    const answer = deferred<unknown>();
    api.forkSession.mockReturnValue(answer.promise);
    const view = renderActs({ api });
    await openAct(view, 'Fork…');
    await view.user.click(inDialog('Fork'));
    await view.user.click(inDialog('Cancel'));
    await act(async () => {
      answer.resolve(makeSession({ id: 'ses-9' }));
      await answer.promise;
    });
    expect(view.navigate).not.toHaveBeenCalled();
  });
});

describe('Rewind to here', () => {
  it('confirms in its words, writes its turn and is pending until its outcome', async () => {
    const view = renderActs({ api });
    await openAct(view, 'Rewind to here');
    expect(dialog()).toHaveAccessibleName('Rewind session');
    expect(
      within(dialog()).getByText(
        "Rewind to before turn 2? The turns from it on leave the conversation and stay in the history. The files go back to that point where the agent's checkpointing is on; otherwise they stay as they are.",
      ),
    ).toBeVisible();
    expect(inDialog('Keep going')).toBeEnabled();
    expect(inDialog('Rewind')).toHaveClass('tai-btn-danger');
    await view.user.click(inDialog('Rewind'));
    await gone();
    expect(api.rewindSession.mock.calls).toEqual([['ses-1', { turn: 2 }]]);
    expect(screen.getByText('Rewinding to before turn 2…')).toBeVisible();
    expect(onPage('Rewind to here')).toBeDisabled();
    expect(onPage('Close…')).toBeEnabled();
    view.receive(sessionFrame('session.rewound', { turn: 2, files_restored: true }));
    expect(onPage('Rewind to here')).toBeEnabled();
  });

  it('keeps the dialog with the refusal, the act pending no more', async () => {
    const answer = deferred<unknown>();
    api.rewindSession.mockReturnValue(answer.promise);
    const refusal = 'turn 2 is not in the conversation: dropped by the rewind to 1';
    const view = renderActs({ api });
    await openAct(view, 'Rewind to here');
    await view.user.click(inDialog('Rewind'));
    expect(inDialog('Rewinding…')).toHaveFocus();
    expect(onPage('Rewind to here')).toBeDisabled();
    await act(async () => {
      answer.reject(new ApiError(refusal, 409));
      await expect(answer.promise).rejects.toThrow();
    });
    expect(await within(dialog()).findByText(refusal)).toBeVisible();
    expect(onPage('Rewind to here')).toBeEnabled();
  });
});

describe('Move to version…', () => {
  const optionsOf = async (view: ActsView) => {
    await view.user.click(within(dialog()).getByRole('combobox', { name: 'Version' }));
    return (await screen.findAllByRole('option')).map((option) => [
      option.textContent,
      option.getAttribute('aria-disabled') === 'true',
    ]);
  };

  it('preselects the active version, newest first, and is pending until its outcome', async () => {
    api.listAgentVersions.mockResolvedValue([
      agentVersion(1),
      agentVersion(2, { active: true }),
      agentVersion(3),
    ]);
    const view = renderActs({ api });
    await openAct(view, 'Move to version…');
    expect(dialog()).toHaveAccessibleName('Move to a version');
    expect(within(dialog()).getByRole('combobox')).toHaveTextContent('v2 (active)');
    expect(
      within(dialog()).getByText(
        "The sandbox starts again in the chosen version's environment, with that version's instructions and skills. The workspace's other files and the home stay.",
      ),
    ).toBeVisible();
    expect(await optionsOf(view)).toEqual([
      ['v3 (current)', true],
      ['v2 (active)', false],
      ['v1', false],
    ]);
    await view.user.keyboard('{Escape}');
    await view.user.click(inDialog('Move'));
    await gone();
    expect(api.moveSessionAgentVersion.mock.calls).toEqual([['ses-1', { version: 2 }]]);
    expect(screen.getByText('Moving to v2…')).toBeVisible();
    expect(onPage('Move to version…')).toBeDisabled();
    view.receive(sessionFrame('error', { code: 'agent_version_refused', message: 'no' }));
    expect(onPage('Move to version…')).toBeEnabled();
  });

  it('preselects nothing on the active version: Move waits for a choice', async () => {
    const view = renderActs({ api });
    await openAct(view, 'Move to version…');
    expect(inDialog('Move')).toBeDisabled();
    expect(await optionsOf(view)).toEqual([
      ['v3 (current, active)', true],
      ['v2', false],
      ['v1', false],
    ]);
    await view.user.click(screen.getByRole('option', { name: 'v1' }));
    await view.user.click(inDialog('Move'));
    await gone();
    expect(api.moveSessionAgentVersion.mock.calls).toEqual([['ses-1', { version: 1 }]]);
  });

  it('keeps the dialog with the refusal', async () => {
    const answer = deferred<unknown>();
    api.moveSessionAgentVersion.mockReturnValue(answer.promise);
    const view = renderActs({ api, session: { agent_version: 2 } });
    await openAct(view, 'Move to version…');
    await view.user.click(inDialog('Move'));
    expect(inDialog('Moving…')).toHaveFocus();
    await act(async () => {
      answer.reject(new ApiError('agent writer is disabled', 409));
      await expect(answer.promise).rejects.toThrow();
    });
    expect(await within(dialog()).findByText('agent writer is disabled')).toBeVisible();
    expect(inDialog('Move')).toBeEnabled();
    expect(onPage('Move to version…')).toBeEnabled();
  });

  it('says in its own line that the versions could not be read again', async () => {
    const view = renderActs({ api });
    await openAct(view, 'Move to version…');
    api.listAgentVersions.mockRejectedValueOnce(new ApiError('versions are away', 503));
    refocusWindow();
    const line = await within(dialog()).findByText('Could not refresh versions: versions are away');
    expect(line).toBeVisible();
    await view.user.click(inDialog('Retry'));
    await waitFor(() => {
      expect(line).not.toBeInTheDocument();
    });
    expect(within(dialog()).getByRole('combobox', { name: 'Version' })).toBeVisible();
  });
});

describe('Close…', () => {
  it('confirms in its words, writes the plain close and is pending until its outcome', async () => {
    const view = renderActs({ api });
    await openAct(view, 'Close…');
    expect(dialog()).toHaveAccessibleName('Close session');
    expect(
      within(dialog()).getByText(
        'Close this session? Its workspace and files are removed. The history stays readable until the retention removes it.',
      ),
    ).toBeVisible();
    expect(inDialog('Keep it')).toBeEnabled();
    expect(within(dialog()).queryByRole('button', { name: 'Close with force' })).toBeNull();
    expect(inDialog('Close session')).toHaveClass('tai-btn-danger');
    await view.user.click(inDialog('Close session'));
    await gone();
    expect(api.closeSession.mock.calls).toEqual([['ses-1', {}]]);
    expect(screen.getByText('Closing…')).toBeVisible();
    expect(onPage('Close…')).toBeDisabled();
    expect(onPage('Force at the row')).toBeDisabled();
    view.receive(sessionFrame('error', { code: 'close_refused', message: TURN_RUNS }));
    expect(onPage('Close…')).toBeEnabled();
    expect(onPage('Force at the row')).toBeEnabled();
  });

  it("has the session's record read again once it is accepted, and not where it is refused", async () => {
    api.closeSession.mockRejectedValueOnce(closeRefusal());
    const view = renderActs({ api });
    await openAct(view, 'Close…');
    expect(api.getSession).toHaveBeenCalledTimes(1);
    await view.user.click(inDialog('Close session'));
    expect(await within(dialog()).findByText(TURN_RUNS)).toBeVisible();
    expect(api.getSession).toHaveBeenCalledTimes(1);
    await view.user.click(inDialog('Close with force'));
    await gone();
    await waitFor(() => {
      expect(api.getSession).toHaveBeenCalledTimes(2);
    });
  });

  it('offers force under the plain refusal, each button off while the other writes', async () => {
    api.closeSession.mockRejectedValueOnce(closeRefusal());
    const view = renderActs({ api, session: { state: 'running' } });
    await openAct(view, 'Close…');
    await view.user.click(inDialog('Close session'));
    const line = await within(dialog()).findByText(TURN_RUNS);
    const force = inDialog('Close with force');
    expect(line.compareDocumentPosition(force)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const again = deferred<unknown>();
    api.closeSession.mockReturnValueOnce(again.promise);
    await view.user.click(inDialog('Close session'));
    expect(inDialog('Closing…')).toHaveFocus();
    expect(inDialog('Close with force')).toBeDisabled();
    await act(async () => {
      again.reject(closeRefusal());
      await expect(again.promise).rejects.toThrow();
    });

    const forced = deferred<unknown>();
    api.closeSession.mockReturnValueOnce(forced.promise);
    await view.user.click(inDialog('Close with force'));
    expect(inDialog('Closing…')).toHaveFocus();
    expect(inDialog('Close session')).toBeDisabled();
    await act(async () => {
      forced.resolve(makeSession({ state: 'closing' }));
      await forced.promise;
    });
    await gone();
    expect(api.closeSession.mock.calls).toEqual([
      ['ses-1', {}],
      ['ses-1', {}],
      ['ses-1', { force: true }],
    ]);
  });

  it('offers no force under any other refusal, the focus staying in the dialog', async () => {
    api.closeSession
      .mockRejectedValueOnce(closeRefusal())
      .mockRejectedValueOnce(new ApiError('session ses-1 is closed', 409));
    const view = renderActs({ api });
    await openAct(view, 'Close…');
    await view.user.click(inDialog('Close session'));
    await view.user.click(
      await within(dialog()).findByRole('button', { name: 'Close with force' }),
    );
    expect(await within(dialog()).findByText('session ses-1 is closed')).toBeVisible();
    expect(within(dialog()).queryByRole('button', { name: 'Close with force' })).toBeNull();
    await settleReads();
    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
  });
});
