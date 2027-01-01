/** The dialog that makes a publication: its kinds, what it sends, and where a refusal is told. */
import { type ApiClient, ApiConflictError, ApiError } from '@tai42/api-client';
import { publicationsListKey } from '@tai42/studio-sdk';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NewPublicationDialog } from './NewPublicationDialog';
import { publication, publishingFacts, renderWithProviders } from './test-utils';

const KIND_HELP =
  'Files serves the folder or file as it is. An app runs a command in the folder and answers on a port.';
const TARGET_HELP = 'The identity of one of your web routes. The chat answers at the new address.';

function renderDialog(client: Partial<ApiClient> = {}, kind?: 'app') {
  const ends = { onCreated: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
  const { queryClient } = renderWithProviders(<NewPublicationDialog kind={kind} {...ends} />, {
    client: { getPublishing: () => Promise.resolve(publishingFacts()), ...client },
  });
  return { ...ends, queryClient };
}

const nameBox = () => screen.findByRole('textbox', { name: 'Name' });
const createButton = () => screen.getByRole('button', { name: 'Create' });

async function chooseKind(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: 'Kind' }));
  await user.click(await screen.findByRole('option', { name: label }));
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('NewPublicationDialog', () => {
  it('offers Files, App and each page kind, and sends nothing on Cancel', async () => {
    const user = userEvent.setup();
    const createPublication = vi.fn<ApiClient['createPublication']>();
    const { onClose } = renderDialog({ createPublication });
    expect(await nameBox()).toHaveAccessibleDescription(
      'Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.example.com.',
    );
    expect(createButton()).toBeDisabled();
    const kind = screen.getByRole('combobox', { name: 'Kind' });
    expect(kind).toHaveAccessibleDescription(KIND_HELP);
    await user.click(kind);
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'Files',
      'App',
      'Chat',
    ]);
    await user.keyboard('{Escape}');
    const dialog = screen.getByRole('dialog', { name: 'New publication' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(createPublication).not.toHaveBeenCalled();
  });

  it('makes a files publication and reads the list again', async () => {
    const user = userEvent.setup();
    const createPublication = vi.fn<ApiClient['createPublication']>(() =>
      Promise.resolve(publication()),
    );
    const { onCreated, onFailed, onClose, queryClient } = renderDialog({ createPublication });
    queryClient.setQueryData(publicationsListKey, { items: [] });
    await user.type(await nameBox(), ' notes {Enter}');
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(createPublication).toHaveBeenCalledExactlyOnceWith({ name: 'notes', kind: 'files' });
    expect(onCreated).toHaveBeenCalledExactlyOnceWith('notes');
    expect(onFailed).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(publicationsListKey)?.isInvalidated).toBe(true);
  });

  it("takes a page kind's target under its own help", async () => {
    const user = userEvent.setup();
    const createPublication = vi.fn<ApiClient['createPublication']>(() =>
      Promise.resolve(publication({ kind: 'chat' })),
    );
    const { onCreated } = renderDialog({ createPublication });
    await user.type(await nameBox(), 'desk');
    expect(screen.queryByRole('textbox', { name: 'Target' })).toBeNull();
    await chooseKind(user, 'Chat');
    const target = screen.getByRole('textbox', { name: 'Target' });
    expect(target).toHaveAccessibleDescription(TARGET_HELP);
    expect(screen.queryByText(KIND_HELP)).toBeNull();
    expect(createButton()).toBeDisabled();
    await user.type(target, 'web-main');
    await user.click(createButton());
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledExactlyOnceWith('desk');
    });
    expect(createPublication).toHaveBeenCalledExactlyOnceWith({
      name: 'desk',
      kind: 'chat',
      target: 'web-main',
    });
  });

  it('shows a fixed kind and offers no other', async () => {
    const user = userEvent.setup();
    const createPublication = vi.fn<ApiClient['createPublication']>(() =>
      Promise.resolve(publication({ kind: 'app' })),
    );
    const { onCreated } = renderDialog({ createPublication }, 'app');
    await user.type(await nameBox(), 'board');
    expect(screen.getByRole('group', { name: 'Kind' })).toHaveTextContent('App');
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.click(createButton());
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledExactlyOnceWith('board');
    });
    expect(createPublication).toHaveBeenCalledExactlyOnceWith({ name: 'board', kind: 'app' });
  });

  it.each([
    ['name', 'Name'],
    ['target', 'Target'],
  ])('shows a refused %s under its field once, and tells the host', async (field, label) => {
    const user = userEvent.setup();
    const text = `the ${field} is refused`;
    const refused = new ApiConflictError(text, { error: text, field });
    const { onCreated, onFailed, onClose } = renderDialog({
      createPublication: () => Promise.reject(refused),
    });
    await user.type(await nameBox(), 'desk');
    await chooseKind(user, 'Chat');
    await user.type(screen.getByRole('textbox', { name: 'Target' }), 'web-main');
    await user.click(createButton());
    expect(await screen.findAllByText(text)).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: label })).toBeInvalid();
    expect(onFailed).toHaveBeenCalledExactlyOnceWith({
      error: refused,
      scope: 'create publication',
      about: 'create publication desk',
    });
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows any other refusal under the form', async () => {
    const user = userEvent.setup();
    renderDialog({ createPublication: () => Promise.reject(new ApiError('store down', 503)) });
    await user.type(await nameBox(), 'notes');
    await user.click(createButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('store down');
    expect(await nameBox()).toBeValid();
  });
});
