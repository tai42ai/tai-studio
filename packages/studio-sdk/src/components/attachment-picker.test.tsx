import type { ApiClient } from '@tai42/api-client';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { deadCredential } from '../hooks/test-dead-credential';
import { ApiProvider } from '../hooks/useApi';
import { UnauthorizedProvider } from '../hooks/useUnauthorized';
import {
  AttachmentChip,
  type AttachmentItem,
  AttachmentPicker,
  attachmentsReady,
} from './attachment-picker';

const uploading: AttachmentItem = { id: 'a', name: 'a.png', size: 5, state: 'uploading' };
const attached: AttachmentItem = {
  id: 'b',
  name: 'b.png',
  size: 1536,
  state: 'attached',
  media: { media_id: 'm-b', kind: 'image' },
};
const failed: AttachmentItem = {
  id: 'c',
  name: 'c.bin',
  size: 2 * 1024 * 1024,
  state: 'failed',
  error: 'application/zip is not an accepted media type',
};

type MediaAccepted = Awaited<ReturnType<ApiClient['uploadMedia']>>;

/** One upload the test settles by hand. */
interface PendingUpload {
  readonly file: File;
  readonly signal: AbortSignal;
  readonly accept: (media: MediaAccepted) => Promise<void>;
  readonly refuse: (error: Error) => Promise<void>;
}

/** A client whose uploads wait for the test, rejecting as `fetch` does when aborted. */
function heldUploads() {
  const uploads: PendingUpload[] = [];
  const uploadMedia = vi.fn((file: File, signal: AbortSignal) => {
    return new Promise<MediaAccepted>((resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(new Error('The operation was aborted.'));
      });
      uploads.push({
        file,
        signal,
        accept: (media) =>
          act(async () => {
            resolve(media);
            await Promise.resolve();
          }),
        refuse: (error) =>
          act(async () => {
            reject(error);
            await Promise.resolve();
          }),
      });
    });
  });
  const at = (index: number): PendingUpload => {
    const upload = uploads[index];
    if (upload === undefined) throw new Error(`no upload ${String(index)}`);
    return upload;
  };
  return { client: { uploadMedia } as unknown as ApiClient, uploadMedia, at };
}

function Host({
  initial = [],
  disabled,
  children,
}: {
  readonly initial?: readonly AttachmentItem[];
  readonly disabled?: boolean;
  readonly children?: ReactNode;
}): ReactNode {
  const [items, setItems] = useState(initial);
  return (
    <>
      <AttachmentPicker items={items} onItemsChange={setItems} disabled={disabled}>
        {children}
      </AttachmentPicker>
      <output>{attachmentsReady(items) ? 'ready' : 'not ready'}</output>
    </>
  );
}

function renderHost(
  props: Parameters<typeof Host>[0] = {},
  onUnauthorized: () => void = () => undefined,
) {
  const held = heldUploads();
  const { container } = render(
    <UnauthorizedProvider value={onUnauthorized}>
      <ApiProvider value={held.client}>
        <Host {...props} />
      </ApiProvider>
    </UnauthorizedProvider>,
  );
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('no file input');
  return { ...held, input };
}

const chips = (): HTMLElement[] => screen.queryAllByRole('listitem');

/** The whole attach control around its button. */
const controlOf = (attach: HTMLElement): HTMLElement | null =>
  attach.closest<HTMLElement>('.tai-stack');

const png = (name: string): File => new File(['12345'], name, { type: 'image/png' });

const apiError = (status: number, message: string): Error =>
  Object.assign(new Error(message), { name: 'ApiError', status });

describe('AttachmentPicker', () => {
  it('opens a picker of several images and documents from "Attach", with no list while empty', async () => {
    const { input } = renderHost();
    const opened = vi.spyOn(input, 'click');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Attach' }));
    expect(opened).toHaveBeenCalledTimes(1);
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain('image/*');
    expect(input.accept).toContain('application/pdf');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('uploads each chosen file at once, and reads its kind when it lands', async () => {
    const { input, uploadMedia, at } = renderHost();
    const note = new File(['hello'], 'note.txt', { type: 'text/plain' });
    await userEvent.setup().upload(input, [png('a.png'), note]);

    expect(uploadMedia).toHaveBeenCalledTimes(2);
    expect(at(0).file.name).toBe('a.png');
    expect(at(1).file).toBe(note);
    expect(chips().map((chip) => chip.textContent)).toEqual([
      'a.png5 BUploading…',
      'note.txt5 BUploading…',
    ]);
    expect(screen.getByText('not ready')).toBeInTheDocument();

    await at(0).accept({ media_id: 'm-1', kind: 'image', mime: 'image/png' });
    await at(1).accept({ media_id: 'm-2', kind: 'document', mime: 'text/plain' });
    expect(chips().map((chip) => chip.textContent)).toEqual([
      'a.png5 Bimage',
      'note.txt5 Bdocument',
    ]);
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it('keeps every settling when two land in one turn, in the order opposite to the choice', async () => {
    const { input, at } = renderHost();
    await userEvent.setup().upload(input, [png('a.png'), png('b.png')]);
    await act(async () => {
      await Promise.all([
        at(1).refuse(apiError(415, 'image/png is not an accepted media type')),
        at(0).accept({ media_id: 'm-1', kind: 'image', mime: 'image/png' }),
      ]);
    });
    expect(chips().map((chip) => chip.textContent)).toEqual([
      'a.png5 Bimage',
      'b.png5 Bimage/png is not an accepted media type',
    ]);
  });

  it.each([
    ['a 413', apiError(413, 'the file exceeds the media read bound (10 bytes)')],
    ['a 415', apiError(415, 'application/zip is not an accepted media type')],
    ['a network failure', new TypeError('Failed to fetch')],
  ])('shows the text of %s under its chip, which stays until removed', async (_, error) => {
    const { input, at } = renderHost();
    const user = userEvent.setup();
    await user.upload(input, png('a.png'));
    await at(0).refuse(error);

    const alert = within(screen.getByRole('listitem')).getByRole('alert');
    expect(alert).toHaveTextContent(error.message);
    expect(alert).toHaveClass('tai-field-error');
    expect(screen.queryByText('Uploading…')).toBeNull();
    const remove = screen.getByRole('button', { name: 'Remove a.png' });
    expect(remove).toHaveAccessibleDescription(error.message);
    expect(screen.getByText('not ready')).toBeInTheDocument();

    await user.click(remove);
    expect(chips()).toEqual([]);
    expect(screen.getByText('ready')).toBeInTheDocument();
  });

  it("hands a 401 to the app's unauthorized handler", async () => {
    const onUnauthorized = vi.fn();
    const { input, at } = renderHost({}, onUnauthorized);
    await userEvent.setup().upload(input, png('a.png'));
    await at(0).refuse(deadCredential());
    expect(await screen.findByRole('alert')).toHaveTextContent('unauthorized');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('aborts the upload of a file removed in flight, and leaves the others alone', async () => {
    const { input, at } = renderHost();
    const user = userEvent.setup();
    await user.upload(input, [png('a.png'), png('b.png')]);
    await user.click(screen.getByRole('button', { name: 'Remove a.png' }));

    expect(at(0).signal.aborted).toBe(true);
    expect(at(1).signal.aborted).toBe(false);
    expect(chips().map((chip) => chip.textContent)).toEqual(['b.png5 BUploading…']);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Attach' })).toHaveFocus();
  });

  it('takes the same file again after its chip was removed', async () => {
    const { input, uploadMedia } = renderHost();
    const user = userEvent.setup();
    await user.upload(input, png('a.png'));
    await user.click(screen.getByRole('button', { name: 'Remove a.png' }));
    expect(input.value).toBe('');
    await user.upload(input, png('a.png'));
    expect(uploadMedia).toHaveBeenCalledTimes(2);
    expect(chips()).toHaveLength(1);
  });

  it('reads the size in KB or MB to one decimal, and the whole name in the title', () => {
    renderHost({ initial: [attached, failed] });
    expect(screen.getByText('1.5 KB')).toBeInTheDocument();
    expect(screen.getByText('2.0 MB')).toBeInTheDocument();
    expect(screen.getByText('b.png')).toHaveAttribute('title', 'b.png');
    expect(screen.getByText('b.png')).toHaveStyle({ textOverflow: 'ellipsis' });
  });

  it("draws the host's chip after the files', in the row and in the tab order", async () => {
    const onRemove = vi.fn();
    renderHost({
      initial: [attached],
      children: <AttachmentChip name="stored.pdf" word="file" onRemove={onRemove} />,
    });
    const list = screen.getByRole('list', { name: 'Attachments' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(chips()[1]).toHaveTextContent('stored.pdffile');

    const user = userEvent.setup();
    const stops = ['Attach', 'Remove b.png', 'Remove stored.pdf'];
    for (const name of stops) {
      await user.tab();
      expect(screen.getByRole('button', { name })).toHaveFocus();
    }
    await user.keyboard('{Enter}');
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the row, where a file's chip stays in it", [attached], () => screen.getByRole('list')],
    [
      'the control, where the row leaves too',
      [],
      () => controlOf(screen.getByRole('button', { name: 'Attach' })),
    ],
  ])("returns the focus of a host's chip that leaves to %s", async (_, files, landing) => {
    function ChipHost(): ReactNode {
      const [stored, setStored] = useState(true);
      return (
        <AttachmentPicker items={files} onItemsChange={vi.fn()}>
          {stored ? (
            <AttachmentChip
              name="stored.pdf"
              onRemove={() => {
                setStored(false);
              }}
            />
          ) : null}
        </AttachmentPicker>
      );
    }
    render(
      <ApiProvider value={heldUploads().client}>
        <ChipHost />
      </ApiProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove stored.pdf' }));
    await waitFor(() => {
      expect(landing()).toHaveFocus();
    });
  });

  it("draws the row for a host's chip alone", () => {
    renderHost({ children: <AttachmentChip name="stored.pdf" word="file" onRemove={vi.fn()} /> });
    expect(chips()).toHaveLength(1);
  });

  it('takes no file and removes none while disabled', () => {
    renderHost({ initial: [attached], disabled: true });
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove b.png' })).toBeDisabled();
  });

  it("surfaces the host's error when its change handler raises", async () => {
    const raised: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
      raised.push(event.error);
    };
    window.addEventListener('error', onError);
    const broken = new Error('host refused the change');
    render(
      <ApiProvider value={heldUploads().client}>
        <AttachmentPicker
          items={[attached]}
          onItemsChange={() => {
            throw broken;
          }}
        />
      </ApiProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove b.png' }));
    window.removeEventListener('error', onError);
    expect(raised).toEqual([broken]);
  });
});

describe('attachmentsReady', () => {
  it.each([
    ['no item', [], true],
    ['attached items alone', [attached, { ...attached, id: 'd' }], true],
    ['an upload in flight', [attached, uploading], false],
    ['a failed upload', [attached, failed], false],
    ['both', [uploading, failed], false],
  ])('over %s', (_, items, ready) => {
    expect(attachmentsReady(items)).toBe(ready);
  });
});
