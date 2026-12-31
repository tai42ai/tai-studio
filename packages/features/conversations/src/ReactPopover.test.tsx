/**
 * The React popover: the emoji it sends, what turns `Send` off, what closes it, and where a
 * refusal shows — under the field while it is open, on the page's line once it is gone.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ReactPopover } from './ReactPopover';
import {
  fullProjection,
  makeMessage,
  makeRoute,
  PageWriteEnds,
  renderWithProviders,
} from './test-utils';
import type { WriteLineEnds } from './write-line';

type Reacted = Awaited<ReturnType<ApiClient['reactToConversationMessage']>>;

const NAME = 'React to message m1';

function clientOf(react: ApiClient['reactToConversationMessage']) {
  return { reactToConversationMessage: react };
}

function stubLine() {
  return {
    line: null,
    started: vi.fn<WriteLineEnds['started']>(),
    failed: vi.fn<WriteLineEnds['failed']>(),
  };
}

/** The popover open over `react`, its ends told to `line`. */
async function openPopover(react: ApiClient['reactToConversationMessage'], line = stubLine()) {
  const user = userEvent.setup();
  const view = renderWithProviders(
    <ReactPopover record={makeMessage()} routes={[makeRoute()]} line={line} />,
    {
      client: clientOf(react),
      projection: fullProjection(),
    },
  );
  const trigger = await screen.findByRole('button', { name: NAME });
  await user.click(trigger);
  const popover = within(screen.getByRole('dialog', { name: NAME }));
  return {
    ...view,
    user,
    trigger,
    popover,
    line,
    field: popover.getByRole('textbox', { name: 'Emoji' }),
    send: popover.getByRole('button', { name: 'Send' }),
  };
}

describe('ReactPopover', () => {
  it('opens on its empty field, with the focus there', async () => {
    const { trigger, field } = await openPopover(vi.fn());
    expect(trigger).toHaveTextContent('React');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', '👍');
  });

  it('opens from the keyboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReactPopover record={makeMessage()} routes={[makeRoute()]} line={stubLine()} />,
      {
        client: clientOf(vi.fn()),
        projection: fullProjection(),
      },
    );
    await screen.findByRole('button', { name: NAME });
    await user.tab();
    expect(screen.getByRole('button', { name: NAME })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: NAME })).toBeInTheDocument();
  });

  it('takes no press on Send while the field is empty or holds only spaces', async () => {
    const react = vi.fn();
    const { user, field, send } = await openPopover(react);
    expect(send).toBeDisabled();
    await user.type(field, '   ');
    expect(send).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(react).not.toHaveBeenCalled();
  });

  it("sends the trimmed emoji to the record's own route and message, and closes on a 200", async () => {
    const react = vi.fn().mockResolvedValue({ reacted: true });
    const { user, trigger, field, send, line } = await openPopover(react);
    await user.type(field, ' 👍 ');
    await user.click(send);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(react).toHaveBeenCalledExactlyOnceWith('chat', 'm1', { emoji: '👍' });
    expect(trigger).toHaveFocus();
    expect(line.started).toHaveBeenCalledOnce();
    expect(line.failed).not.toHaveBeenCalled();
  });

  it('takes no second press while the request runs', async () => {
    const reply = deferred<Reacted>();
    const react = vi.fn(() => reply.promise);
    const { user, popover, field } = await openPopover(react);
    await user.type(field, 'thumbsup{Enter}');
    const sending = await popover.findByRole('button', { name: 'Sending…' });
    expect(sending).toHaveAttribute('aria-disabled', 'true');
    await user.click(sending);
    await user.type(field, '{Enter}');
    expect(react).toHaveBeenCalledOnce();
    await act(async () => {
      reply.resolve({ reacted: true });
      await reply.promise;
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('closes on Escape with the focus back on React, and opens empty again', async () => {
    const react = vi.fn();
    const { user, trigger, field } = await openPopover(react);
    await user.type(field, '👍');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(react).not.toHaveBeenCalled();
    await user.click(trigger);
    expect(screen.getByRole('textbox', { name: 'Emoji' })).toHaveValue('');
  });

  it("shows the server's words under the field on a refusal, the emoji kept", async () => {
    const react = vi.fn().mockRejectedValue(new ApiError('REACTION_INVALID', 400));
    const { user, popover, field, send, line } = await openPopover(react);
    await user.type(field, 'x');
    await user.click(send);
    const words = await popover.findByText('REACTION_INVALID');
    expect(field.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field).toHaveValue('x');
    expect(popover.getByRole('button', { name: 'Send' })).toBeEnabled();
    expect(line.failed).not.toHaveBeenCalled();
  });

  it("gives a refusal that lands after Escape to the page's line, with no seat", async () => {
    const reply = deferred<Reacted>();
    const { user, field, line } = await openPopover(() => reply.promise);
    await user.type(field, '👍{Enter}');
    await user.keyboard('{Escape}');
    const error = new ApiError('the channel takes no reactions', 501);
    reply.reject(error);
    await waitFor(() => {
      expect(line.failed).toHaveBeenCalledExactlyOnceWith({
        seat: null,
        scope: 'react to message',
        about: 'react to message m1',
        error,
      });
    });
  });

  it("gives a refusal that lands after the message is gone to the page's line", async () => {
    const reply = deferred<Reacted>();
    const { user, field, line, rerender } = await openPopover(() => reply.promise);
    await user.type(field, '👍{Enter}');
    rerender(<></>);
    reply.reject(new ApiError('the channel takes no reactions', 501));
    await waitFor(() => {
      expect(line.failed).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ seat: null, about: 'react to message m1' }),
      );
    });
  });

  /** A request sent and left by Escape, and the popover opened again with text in its field. */
  async function reopenedOver(reply: Promise<Reacted>) {
    const opened = await openPopover(() => reply);
    const { user, field, trigger } = opened;
    await user.type(field, '👍{Enter}');
    await user.keyboard('{Escape}');
    await user.click(trigger);
    await user.type(screen.getByRole('textbox', { name: 'Emoji' }), 'thumbs');
    return opened;
  }

  it("gives a refusal of an earlier opening's request to the page's line, the one opened since left open", async () => {
    const reply = deferred<Reacted>();
    const { line } = await reopenedOver(reply.promise);
    reply.reject(new ApiError('the channel takes no reactions', 501));
    await waitFor(() => {
      expect(line.failed).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ seat: null, about: 'react to message m1' }),
      );
    });
    expect(screen.getByRole('textbox', { name: 'Emoji' })).toHaveValue('thumbs');
    expect(screen.queryByText('the channel takes no reactions')).toBeNull();
  });

  it("leaves the popover opened since open on a 200 of an earlier opening's request", async () => {
    const reply = deferred<Reacted>();
    const { queryClient, line } = await reopenedOver(reply.promise);
    reply.resolve({ reacted: true });
    await waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    expect(screen.getByRole('textbox', { name: 'Emoji' })).toHaveValue('thumbs');
    expect(line.failed).not.toHaveBeenCalled();
  });

  it("reads on the page's line as the message it failed on, until the next reaction starts", async () => {
    const user = userEvent.setup();
    const first = deferred<Reacted>();
    const react = vi
      .fn<ApiClient['reactToConversationMessage']>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ reacted: true });
    renderWithProviders(
      <PageWriteEnds route="chat" thread="t">
        {(ends) => <ReactPopover record={makeMessage()} routes={[makeRoute()]} line={ends.line} />}
      </PageWriteEnds>,
      { client: clientOf(react), projection: fullProjection() },
    );
    await user.click(await screen.findByRole('button', { name: NAME }));
    await user.type(screen.getByRole('textbox', { name: 'Emoji' }), '👍{Enter}');
    await user.keyboard('{Escape}');
    first.reject(new ApiError('the channel takes no reactions', 501));
    const words = 'Could not react to message m1: the channel takes no reactions';
    expect(await screen.findByText(words)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: NAME }));
    await user.type(screen.getByRole('textbox', { name: 'Emoji' }), '👍{Enter}');
    await waitFor(() => {
      expect(screen.queryByText(words)).toBeNull();
    });
  });
});
