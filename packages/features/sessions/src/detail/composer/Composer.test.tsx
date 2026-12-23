/**
 * The composer: its keyboard, what it sends, every state "Send" is disabled in, a send in flight,
 * a refusal, and where the focus stands after each.
 */
import { ApiError } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';
import { Composer, type ComposerProps } from './Composer';

/** A promise the test settles by hand. */
function held<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

const ACCEPTED = { input_id: 'in-1', turn: 1 };
const IMAGE = { media_id: 'm-1', kind: 'image', mime: 'image/png' };
const png = (name: string): File => new File(['12345'], name, { type: 'image/png' });

let api: Record<'sendSessionInput' | 'uploadMedia', Mock>;

beforeEach(() => {
  api = {
    sendSessionInput: vi.fn(() => Promise.resolve(ACCEPTED)),
    uploadMedia: vi.fn(() => Promise.resolve(IMAGE)),
  };
});

function renderComposer(props: Partial<ComposerProps> = {}) {
  const view = renderWithProviders(
    <Composer
      sessionId="ses-1"
      placeholder="Message the agent"
      disabled={false}
      attaches
      lineEnds={unheldLineEnds}
      {...props}
    />,
    { client: api },
  );
  const files = view.container.querySelector<HTMLInputElement>('input[type="file"]');
  if (files === null) throw new Error('no file input');
  return { ...view, files, user: userEvent.setup() };
}

const message = () => screen.getByRole('textbox', { name: 'Message' });
const sendButton = () => screen.getByRole('button', { name: 'Send' });

describe('the message', () => {
  it('is named by a hidden label and carries the placeholder it is given', () => {
    renderComposer({ placeholder: 'Send a message to retry' });
    expect(message()).toHaveAttribute('aria-label', 'Message');
    expect(message()).toHaveAttribute('placeholder', 'Send a message to retry');
    expect(screen.getByText('Message')).toHaveClass('tai-visually-hidden');
  });

  it('sends on Enter the text as typed, then clears and keeps the focus', async () => {
    const { user } = renderComposer();
    await user.type(message(), ' hello {Enter}');
    expect(api.sendSessionInput.mock.calls).toEqual([
      ['ses-1', { text: ' hello ', attachments: [] }],
    ]);
    await waitFor(() => {
      expect(message()).toHaveValue('');
    });
    expect(message()).toHaveFocus();
    expect(sendButton()).toBeDisabled();
  });

  it('breaks the line on Shift+Enter', async () => {
    const { user } = renderComposer();
    await user.type(message(), 'one{Shift>}{Enter}{/Shift}two');
    expect(message()).toHaveValue('one\ntwo');
    expect(api.sendSessionInput).not.toHaveBeenCalled();
  });

  it.each([
    ['within it', { isComposing: true }],
    // Safari's order: the key comes after `compositionend`.
    ['after it', { isComposing: false, keyCode: 229 }],
  ])('leaves the Enter that ends a composition, sent %s, to the text', (_, sent) => {
    renderComposer();
    fireEvent.compositionStart(message());
    fireEvent.change(message(), { target: { value: 'にほん' } });
    if (!sent.isComposing) fireEvent.compositionEnd(message());
    const untouched = fireEvent.keyDown(message(), { key: 'Enter', ...sent });
    expect(untouched).toBe(true);
    expect(api.sendSessionInput).not.toHaveBeenCalled();
    expect(message()).toHaveValue('にほん');
  });

  it('sends once for two Enters in a row', async () => {
    renderComposer();
    fireEvent.change(message(), { target: { value: 'hello' } });
    fireEvent.keyDown(message(), { key: 'Enter' });
    fireEvent.keyDown(message(), { key: 'Enter' });
    await waitFor(() => {
      expect(message()).toHaveValue('');
    });
    expect(api.sendSessionInput).toHaveBeenCalledTimes(1);
  });
});

describe('"Send"', () => {
  it('sends on a press, and the focus lands in the message', async () => {
    const { user } = renderComposer();
    await user.type(message(), 'hello');
    await user.click(sendButton());
    expect(api.sendSessionInput).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(message()).toHaveValue('');
    });
    expect(message()).toHaveFocus();
  });

  it.each(['', '   '])(
    'is disabled, and Enter sends and types nothing, over "%s"',
    async (text) => {
      const { user } = renderComposer();
      await user.click(message());
      if (text !== '') await user.keyboard(text);
      expect(sendButton()).toBeDisabled();
      await user.keyboard('{Enter}');
      expect(message()).toHaveValue(text);
      expect(api.sendSessionInput).not.toHaveBeenCalled();
    },
  );

  it('is disabled with every other control while the session takes no message', () => {
    renderComposer({ disabled: true });
    expect(message()).toBeDisabled();
    expect(sendButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
  });

  it('waits for an upload, then sends its id alone where there is no text', async () => {
    const upload = held<typeof IMAGE>();
    api.uploadMedia.mockReturnValue(upload.promise);
    const { user, files } = renderComposer();
    await user.upload(files, png('a.png'));
    expect(sendButton()).toBeDisabled();

    await act(async () => {
      upload.resolve(IMAGE);
      await upload.promise;
    });
    await user.click(sendButton());
    expect(api.sendSessionInput).toHaveBeenCalledWith('ses-1', {
      text: null,
      attachments: ['m-1'],
    });
    await waitFor(() => {
      expect(screen.queryByRole('listitem')).toBeNull();
    });
  });

  it('is disabled over a failed upload until its chip is removed', async () => {
    api.uploadMedia.mockRejectedValue(new ApiError('application/zip is not accepted', 415));
    const { user, files } = renderComposer();
    await user.upload(files, png('a.png'));
    await user.type(message(), 'hello{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('application/zip is not accepted');
    expect(sendButton()).toBeDisabled();
    expect(api.sendSessionInput).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Remove a.png' }));
    expect(sendButton()).toBeEnabled();
  });

  it('is reached in order: the message, "Attach", each "Remove", "Send"', async () => {
    const { user, files } = renderComposer();
    await user.upload(files, png('a.png'));
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.tab();
    expect(message()).toHaveFocus();
    for (const name of ['Attach', 'Remove a.png', 'Send']) {
      await user.tab();
      expect(screen.getByRole('button', { name })).toHaveFocus();
    }
  });
});

describe('a send in flight', () => {
  it('reads "Sending…" and holds the content, the focus still in the message', async () => {
    const answer = held<typeof ACCEPTED>();
    api.sendSessionInput.mockReturnValue(answer.promise);
    const { user, files } = renderComposer();
    await user.upload(files, png('a.png'));
    await user.type(message(), 'hello{Enter}');

    const pending = screen.getByRole('button', { name: 'Sending…' });
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(message()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove a.png' })).toBeDisabled();
    await user.keyboard('more{Enter}');
    await user.click(pending);
    expect(message()).toHaveValue('hello');
    expect(api.sendSessionInput).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer.resolve(ACCEPTED);
      await answer.promise;
    });
    await screen.findByRole('button', { name: 'Send' });
    expect(message()).toHaveValue('');
  });
});

describe('a refused send', () => {
  it.each([
    ['a refusal', new ApiError('kind writer accepts no images', 400)],
    ['no answer', new TypeError('Failed to fetch')],
  ])('shows the text of %s, keeps the content, and leaves with the next send', async (_, error) => {
    api.sendSessionInput.mockRejectedValueOnce(error);
    const { user, files } = renderComposer();
    await user.upload(files, png('a.png'));
    await user.type(message(), 'hello');
    await user.click(sendButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(error.message);
    expect(message()).toHaveValue('hello');
    expect(message()).toHaveFocus();
    expect(screen.getByRole('listitem')).toHaveTextContent('a.png');

    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(message()).toHaveValue('');
    });
    expect(api.sendSessionInput).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

it('keeps the focus in the page when the session stops taking a message while the person types', async () => {
  const { user, rerender } = renderComposer();
  await user.type(message(), 'hel');
  expect(message()).toHaveFocus();
  rerender(null);
  expect(screen.queryByRole('textbox')).toBeNull();
  await waitFor(() => {
    expect(document.body).not.toHaveFocus();
  });
});
