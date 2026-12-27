/** The upload window: what each mode says it does with an id that exists, the batch it lists, the
 * wait for the stored names, and "Upload" over its own write. */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import { fullProjection, renderWithProviders, storedFile, type StubApiClient } from './test-utils';

it('keeps the focus on the text "Upload" while it runs and after a refusal', async () => {
  const user = userEvent.setup();
  const upload = deferred<never>();
  const uploadStorageResource = vi.fn(() => upload.promise);
  renderWithProviders(<StoragePage search={{}} />, {
    client: {
      getStorageInfo: vi.fn().mockResolvedValue({
        present: true,
        provider: 'LocalStorage',
        module: 'plugin.storage',
        surfaces: ['storage'],
      }),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
      uploadStorageResource,
    },
    projection: fullProjection(),
    navigate: vi.fn(),
  });
  await user.click(await screen.findByRole('button', { name: 'Upload' }));
  const dialog = await screen.findByRole('dialog');
  const button = within(dialog).getByRole('button', { name: 'Upload' });
  expect(button).toBeDisabled();
  await user.type(within(dialog).getByLabelText('Resource id'), 'a.txt');
  await user.type(within(dialog).getByLabelText('Text content'), 'x');
  button.focus();
  await user.keyboard('{Enter}');

  expect(button).not.toHaveAttribute('disabled');
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveAccessibleName('Uploading…');
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(uploadStorageResource).toHaveBeenCalledTimes(1);

  await act(async () => {
    upload.reject(new ApiError('upload refused', 409));
    await upload.promise.catch(() => undefined);
  });
  expect(await within(dialog).findByText('upload refused')).toBeInTheDocument();
  expect(button).toHaveAccessibleName('Upload');
  expect(button).toHaveFocus();
});

const OVERWRITES = 'Uploading an existing id overwrites its content.';
const REFUSES = 'A file whose id is already stored is refused.';
const WAITS = 'Checking the stored names. The upload waits for them.';
const UNCHECKED =
  'The stored names could not be checked. A file whose id is already stored is overwritten.';

const listed = (...ids: string[]) => ({ resources: ids.map((id) => storedFile(id)) });
const text = (name: string) => new File(['abc'], name, { type: 'text/plain' });
const picture = (name: string) => new File([new Uint8Array([0xff, 0xfe, 0x00])], name);

/** The upload window of a page served through `surface`, in Files mode. */
async function openFiles(client: StubApiClient, surface: 'storage' | 'templates' = 'storage') {
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  renderWithProviders(<StoragePage search={{}} />, {
    client: {
      getStorageInfo: vi.fn().mockResolvedValue({
        present: true,
        provider: 'LocalStorage',
        module: 'plugin.storage',
        surfaces: [surface],
      }),
      ...client,
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Upload' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.click(dialog.getByRole('radio', { name: 'Files' }));
  return {
    user,
    dialog,
    choose: (...files: File[]) => user.upload(dialog.getByLabelText('Choose files'), files),
    upload: () => dialog.getByRole('button', { name: 'Upload' }),
    rows: () =>
      within(dialog.getByRole('list', { name: 'Selected files' }))
        .getAllByRole('listitem')
        .map((row) => row.textContent),
  };
}

describe('what the window says of an id that exists', () => {
  it('is that Text overwrites it and Files refuses it', async () => {
    const { user, dialog } = await openFiles({
      listStorageResources: vi.fn().mockResolvedValue(listed('a.txt')),
    });
    expect(await dialog.findByText(REFUSES)).toBeInTheDocument();
    expect(dialog.queryByText(OVERWRITES)).not.toBeInTheDocument();
    await user.click(dialog.getByRole('radio', { name: 'Text' }));
    expect(dialog.getByText(OVERWRITES)).toBeInTheDocument();
    expect(dialog.queryByText(REFUSES)).not.toBeInTheDocument();
  });

  it('is that Files overwrites it where the stored names could not be read', async () => {
    const uploadStorageResource = vi.fn().mockResolvedValue({ stored: true });
    const { user, dialog, choose, upload } = await openFiles({
      listStorageResources: vi.fn().mockRejectedValue(new ApiError('the list is down', 503)),
      uploadStorageResource,
    });
    expect(await dialog.findByText(UNCHECKED)).toBeInTheDocument();
    expect(dialog.queryByText(REFUSES)).not.toBeInTheDocument();
    await choose(text('a.txt'));
    await user.click(upload());
    await waitFor(() => {
      expect(uploadStorageResource).toHaveBeenCalledExactlyOnceWith({
        id: 'a.txt',
        content_base64: 'YWJj',
      });
    });
  });
});

it('holds a batch of files until the stored names are read, then checks it', async () => {
  const list = deferred<ReturnType<typeof listed>>();
  const { dialog, choose, upload } = await openFiles({
    listStorageResources: vi.fn(() => list.promise),
  });
  await choose(text('a.txt'));
  expect(dialog.getByText(WAITS)).toBeInTheDocument();
  expect(upload()).toBeDisabled();

  await act(async () => {
    list.resolve(listed('a.txt'));
    await list.promise;
  });
  expect(await dialog.findByText(/already exist or repeat/)).toBeInTheDocument();
  expect(upload()).toBeDisabled();

  await choose(text('b.txt'));
  expect(upload()).toBeEnabled();
});

it('lists the files now chosen, also after one name was picked twice', async () => {
  const { choose, rows } = await openFiles({
    listStorageResources: vi.fn().mockResolvedValue(listed()),
  });
  await choose(text('a.txt'), text('a.txt'));
  expect(rows()).toEqual(['a.txtConflict', 'a.txtConflict']);
  await choose(text('b.txt'));
  expect(rows()).toEqual(['b.txtReady']);
});

it('tells the page of a batch refused for a file that is no text, once the window is gone', async () => {
  const uploadTemplate = vi.fn();
  const logo = picture('logo.png');
  const bytes = deferred<ArrayBuffer>();
  vi.spyOn(logo, 'arrayBuffer').mockReturnValue(bytes.promise);
  const { user, choose, upload } = await openFiles(
    { listTemplates: vi.fn().mockResolvedValue([]), uploadTemplate },
    'templates',
  );
  await choose(text('a.txt'), logo);
  await user.click(upload());
  await cancelDialog(screen.getByRole('dialog'));

  await act(async () => {
    bytes.resolve(new Uint8Array([0xff, 0xfe, 0x00]).buffer);
    await bytes.promise;
  });
  expect(
    await screen.findByText(
      'Could not upload 2 files: These files are not UTF-8 text: logo.png. Only text can be stored here: this deployment does not serve the storage doors, or your access does not reach them.',
    ),
  ).toBeInTheDocument();
  expect(uploadTemplate).not.toHaveBeenCalled();
});
