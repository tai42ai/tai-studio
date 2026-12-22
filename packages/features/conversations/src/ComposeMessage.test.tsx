/**
 * Tests for the compose box: the send that POSTs the typed text, the clear +
 * transcript invalidation on success, the empty-input guard, the pending disable,
 * and the loud send failure that keeps the typed text, for a session that may send.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ComposeMessage } from './ComposeMessage';
import { conversationTranscriptPrefix } from './keys';
import {
  fullProjection,
  PageWriteEnds,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

type Sent = Awaited<ReturnType<ApiClient['sendConversationThreadMessage']>>;

function renderCompose(client: StubApiClient) {
  return renderWithProviders(
    <PageWriteEnds route="chat" thread="svc-chat/u1">
      {(ends) => <ComposeMessage route="chat" threadId="svc-chat/u1" line={ends.line} />}
    </PageWriteEnds>,
    { client, projection: fullProjection() },
  );
}

describe('ComposeMessage', () => {
  it('sends the typed text, clears the box, and invalidates the transcript read', async () => {
    const user = userEvent.setup();
    const sendConversationThreadMessage = vi
      .fn()
      .mockResolvedValue({ message_id: 'm9', thread_id: 'svc-chat/u1' });
    const { queryClient } = renderCompose({ sendConversationThreadMessage });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const box = await screen.findByRole('textbox', { name: 'Message' });
    await user.type(box, 'On it.');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(sendConversationThreadMessage).toHaveBeenCalledWith('chat', {
        thread_id: 'svc-chat/u1',
        text: 'On it.',
      });
    });
    await waitFor(() => {
      expect(box).toHaveValue('');
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: conversationTranscriptPrefix('chat', 'svc-chat/u1'),
    });
  });

  it('trims surrounding whitespace before sending', async () => {
    const user = userEvent.setup();
    const sendConversationThreadMessage = vi
      .fn()
      .mockResolvedValue({ message_id: 'm9', thread_id: 'svc-chat/u1' });
    renderCompose({ sendConversationThreadMessage });

    await user.type(await screen.findByRole('textbox', { name: 'Message' }), '  hi  ');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(sendConversationThreadMessage).toHaveBeenCalledWith('chat', {
        thread_id: 'svc-chat/u1',
        text: 'hi',
      });
    });
  });

  it('takes no press on the send button while the box is empty or whitespace-only', async () => {
    const user = userEvent.setup();
    const sendConversationThreadMessage = vi.fn();
    renderCompose({ sendConversationThreadMessage });

    expect(await screen.findByRole('button', { name: 'Send' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Message' }), '   ');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(sendConversationThreadMessage).not.toHaveBeenCalled();
  });

  it('keeps the typed text and shows the failure when a send is refused', async () => {
    const user = userEvent.setup();
    const sendConversationThreadMessage = vi
      .fn()
      .mockRejectedValue(new ApiError('send denied', 403));
    renderCompose({ sendConversationThreadMessage });

    const box = await screen.findByRole('textbox', { name: 'Message' });
    await user.type(box, 'On it.');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('send denied')).toBeInTheDocument();
    expect(box).toHaveValue('On it.');
  });

  describe('the focus after a press on "Send"', () => {
    async function press(send: () => Promise<Sent>) {
      const user = userEvent.setup();
      const sendConversationThreadMessage = vi.fn(send);
      renderCompose({ sendConversationThreadMessage });
      const box = await screen.findByRole('textbox', { name: 'Message' });
      await user.type(box, 'On it.');
      const button = screen.getByRole('button', { name: 'Send' });
      button.focus();
      await user.keyboard('{Enter}');
      return { user, box, button, sendConversationThreadMessage };
    }

    it('stays on the button on a success, which takes no press on the emptied box', async () => {
      const { user, box, button, sendConversationThreadMessage } = await press(() =>
        Promise.resolve({ message_id: 'm9', thread_id: 'svc-chat/u1' }),
      );
      await waitFor(() => {
        expect(box).toBeEnabled();
      });
      expect(box).toHaveValue('');
      expect(button).toHaveFocus();
      expect(button).not.toHaveAttribute('disabled');
      expect(button).toHaveAttribute('aria-disabled', 'true');
      await user.keyboard('{Enter}');
      expect(sendConversationThreadMessage).toHaveBeenCalledOnce();
    });

    it('stays on the button on a refusal, the text kept', async () => {
      const { box, button } = await press(() => Promise.reject(new Error('refused')));
      expect(await screen.findByText('refused')).toBeInTheDocument();
      expect(box).toHaveValue('On it.');
      expect(button).toHaveFocus();
      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute('aria-disabled');
    });
  });
});
