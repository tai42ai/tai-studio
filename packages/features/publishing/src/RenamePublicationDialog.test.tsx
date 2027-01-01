/** The rename's dialog: its states, what it sends and reads again, and where a refusal is told. */
import { type ApiClient, ApiConflictError, ApiError } from '@tai42/api-client';
import { publicationKey, publicationsListKey } from '@tai42/studio-sdk';
import { cancelDialog } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RenamePublicationDialog } from './RenamePublicationDialog';
import { publication, publishingFacts, renderWithProviders } from './test-utils';

const NOTE = 'The address changes at once; the old one and the preview links stop answering.';

function renderRename(client: Partial<ApiClient>) {
  const ends = { onRenamed: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
  function Host() {
    const [open, setOpen] = useState(true);
    if (!open) return null;
    return (
      <RenamePublicationDialog
        name="notes"
        {...ends}
        onClose={() => {
          ends.onClose();
          setOpen(false);
        }}
      />
    );
  }
  const { queryClient } = renderWithProviders(<Host />, {
    client: { getPublishing: () => Promise.resolve(publishingFacts()), ...client },
  });
  return { ...ends, queryClient };
}

const newName = () => screen.findByRole('textbox', { name: 'New name' });
const rename = () => screen.getByRole('button', { name: 'Rename' });

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('RenamePublicationDialog', () => {
  it('says what a name is and what the rename changes, and sends nothing on Cancel', async () => {
    const renamePublication = vi.fn<ApiClient['renamePublication']>();
    const { onClose } = renderRename({ renamePublication });
    expect(await newName()).toHaveAccessibleDescription(
      'Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.example.com.',
    );
    const dialog = screen.getByRole('dialog', { name: 'Rename notes' });
    expect(dialog).toHaveTextContent(NOTE);
    expect(rename()).toBeDisabled();
    await cancelDialog(dialog);
    expect(onClose).toHaveBeenCalledOnce();
    expect(renamePublication).not.toHaveBeenCalled();
  });

  it('renames it, drops the reads under the old name and reads the list again', async () => {
    const user = userEvent.setup();
    const renamePublication = vi.fn<ApiClient['renamePublication']>(() =>
      Promise.resolve(publication({ name: 'journal' })),
    );
    const { onRenamed, onFailed, onClose, queryClient } = renderRename({ renamePublication });
    queryClient.setQueryData(publicationsListKey, {});
    queryClient.setQueryData(publicationKey('notes'), {});
    await user.type(await newName(), ' journal ');
    await user.click(rename());
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(renamePublication).toHaveBeenCalledExactlyOnceWith('notes', { new_name: 'journal' });
    expect(onRenamed).toHaveBeenCalledExactlyOnceWith('journal');
    expect(onFailed).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(publicationKey('notes'))).toBeUndefined();
    expect(queryClient.getQueryState(publicationsListKey)?.isInvalidated).toBe(true);
  });

  it('shows a refused name under its field once, and tells the host', async () => {
    const user = userEvent.setup();
    const text = 'a publication named journal exists';
    const refused = new ApiConflictError(text, { error: text, field: 'new_name' });
    const { onRenamed, onFailed, onClose } = renderRename({
      renamePublication: () => Promise.reject(refused),
    });
    await user.type(await newName(), 'journal');
    await user.click(rename());
    expect(await screen.findAllByText(text)).toHaveLength(1);
    expect(await newName()).toBeInvalid();
    expect(await newName()).toHaveValue('journal');
    expect(onFailed).toHaveBeenCalledExactlyOnceWith({
      error: refused,
      scope: 'rename publication',
      about: 'rename publication notes',
    });
    expect(onRenamed).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows any other refusal under the form', async () => {
    const user = userEvent.setup();
    renderRename({
      renamePublication: () => Promise.reject(new ApiError('the store is down', 503)),
    });
    await user.type(await newName(), 'journal');
    await user.click(rename());
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
    expect(await newName()).toBeValid();
  });

  it('is the off note with Cancel alone while publishing is off', async () => {
    const text = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
    const { onClose } = renderRename({
      getPublishing: () => Promise.reject(new ApiError(text, 501, 'publishing-not-configured')),
    });
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    await cancelDialog(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
