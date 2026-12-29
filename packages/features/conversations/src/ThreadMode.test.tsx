/**
 * Tests for the thread reply-mode control: the read that sets the checkbox, the
 * flip that PUTs the new mode and invalidates the read, the pending disable, and
 * the loud failure of both the read and the flip, for a session that may set the mode.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { conversationThreadModeKey } from './keys';
import {
  fullProjection,
  PageWriteEnds,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';
import { ThreadMode } from './ThreadMode';

function renderMode(client: StubApiClient) {
  return renderWithProviders(
    <PageWriteEnds route="chat" thread="svc-chat/u1">
      {(ends) => <ThreadMode route="chat" threadId="svc-chat/u1" line={ends.line} />}
    </PageWriteEnds>,
    { client, projection: fullProjection() },
  );
}

describe('ThreadMode', () => {
  it("keeps the mode over a failed re-read, said on the screen's line", async () => {
    renderMode({
      getConversationThreadMode: vi
        .fn()
        .mockResolvedValueOnce({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' })
        .mockRejectedValue(new ApiError('mode down', 502)),
    });
    expect(
      await screen.findByRole('checkbox', { name: 'Agent replies automatically' }),
    ).toBeChecked();
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh conversations: mode down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Agent replies automatically' })).toBeChecked();
  });

  it('reads the mode on mount and checks the box for the agent mode', async () => {
    const getConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' });
    renderMode({ getConversationThreadMode });

    const box = await screen.findByRole('checkbox', { name: 'Agent replies automatically' });
    await waitFor(() => expect(box).toBeChecked());
    expect(getConversationThreadMode).toHaveBeenCalledWith(
      'chat',
      'svc-chat/u1',
      expect.anything(),
    );
  });

  it('leaves the box unchecked for the manual mode', async () => {
    const getConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'manual', source: 'thread' });
    renderMode({ getConversationThreadMode });

    const box = await screen.findByRole('checkbox', { name: 'Agent replies automatically' });
    expect(box).not.toBeChecked();
    expect(screen.getByText('New messages wait for a human reply.')).toBeInTheDocument();
  });

  it("shows the hold of the conversation the thread stands for, under that conversation's id", async () => {
    renderMode({
      getConversationThreadMode: vi
        .fn()
        .mockResolvedValue({ thread_id: 'person-1', mode: 'manual', source: 'thread' }),
    });
    expect(
      await screen.findByRole('checkbox', { name: 'Agent replies automatically' }),
    ).not.toBeChecked();
    expect(screen.getByText('New messages wait for a human reply.')).toBeInTheDocument();
  });

  it('shows a skeleton while the mode loads', () => {
    const getConversationThreadMode = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderMode({ getConversationThreadMode });
    expect(document.querySelector('.tai-skeleton')).not.toBeNull();
  });

  it('flips to manual and invalidates the mode read on success', async () => {
    const user = userEvent.setup();
    const setConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'manual', source: 'thread' });
    const getConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' });
    const { queryClient } = renderMode({ getConversationThreadMode, setConversationThreadMode });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await user.click(await screen.findByRole('checkbox', { name: 'Agent replies automatically' }));
    await waitFor(() => {
      expect(setConversationThreadMode).toHaveBeenCalledWith('chat', 'svc-chat/u1', 'manual');
    });
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: conversationThreadModeKey('chat', 'svc-chat/u1'),
      });
    });
  });

  it('flips to agent from the manual mode', async () => {
    const user = userEvent.setup();
    const setConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'thread' });
    const getConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'manual', source: 'thread' });
    renderMode({ getConversationThreadMode, setConversationThreadMode });

    await user.click(await screen.findByRole('checkbox', { name: 'Agent replies automatically' }));
    await waitFor(() => {
      expect(setConversationThreadMode).toHaveBeenCalledWith('chat', 'svc-chat/u1', 'agent');
    });
  });

  it('raises the mode-read failure loudly with a retry', async () => {
    const user = userEvent.setup();
    const getConversationThreadMode = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('mode read boom', 500))
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' });
    renderMode({ getConversationThreadMode });

    expect(await screen.findByRole('alert')).toHaveTextContent('mode read boom');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByRole('checkbox', { name: 'Agent replies automatically' }),
    ).toBeInTheDocument();
  });

  it('surfaces a flip failure loudly without hiding the control', async () => {
    const user = userEvent.setup();
    const setConversationThreadMode = vi.fn().mockRejectedValue(new ApiError('flip denied', 403));
    const getConversationThreadMode = vi
      .fn()
      .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' });
    renderMode({ getConversationThreadMode, setConversationThreadMode });

    await user.click(await screen.findByRole('checkbox', { name: 'Agent replies automatically' }));
    expect(await screen.findByText('flip denied')).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Agent replies automatically' }),
    ).toBeInTheDocument();
  });

  it.each(['lands', 'is refused'])(
    'keeps the focus on the box while the flip runs and after it %s, and flips once',
    async (end) => {
      const user = userEvent.setup();
      const flip = deferred<Awaited<ReturnType<ApiClient['setConversationThreadMode']>>>();
      const setConversationThreadMode = vi.fn(() => flip.promise);
      renderMode({
        getConversationThreadMode: vi
          .fn()
          .mockResolvedValue({ thread_id: 'svc-chat/u1', mode: 'agent', source: 'route' }),
        setConversationThreadMode,
      });
      const box = await screen.findByRole('checkbox', { name: 'Agent replies automatically' });
      box.focus();
      await user.keyboard(' ');
      await waitFor(() => {
        expect(box).toHaveAttribute('aria-disabled', 'true');
      });
      expect(box).not.toHaveAttribute('disabled');
      expect(box).toHaveFocus();
      await user.keyboard(' ');
      expect(setConversationThreadMode).toHaveBeenCalledTimes(1);

      await act(async () => {
        if (end === 'lands')
          flip.resolve({ thread_id: 'svc-chat/u1', mode: 'manual', source: 'thread' });
        else flip.reject(new ApiError('flip denied', 403));
        await flip.promise.catch(() => undefined);
      });
      await waitFor(() => {
        expect(box).not.toHaveAttribute('aria-disabled');
      });
      expect(box).toHaveFocus();
    },
  );
});
