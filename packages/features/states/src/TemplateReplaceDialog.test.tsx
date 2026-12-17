/**
 * The template Replace confirm: what it says about the template's jq file in each case, the jq
 * choice it hands the replace (the uploaded text, kept, or removed), the keyboard path to the
 * removal checkbox, and a failed replace rendering in place.
 */
import { ApiError } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PendingTemplateReplace } from './state-template-upload';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';
import { clickWhenInteractable, renderWithProviders } from './test-utils';

const document = { kind: 'state-template', name: 'notes', schema: {} };
const jqFile = { fileName: 'notes.jq', text: 'def notes_count: length;\n' };

function renderDialog(pending: Omit<PendingTemplateReplace, 'name' | 'document'>) {
  const onReplace = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  renderWithProviders(
    <TemplateReplaceDialog
      pending={{ name: 'notes', document, ...pending }}
      onClose={onClose}
      onReplace={onReplace}
    />,
    { client: {} },
  );
  return { onReplace, onClose, user: userEvent.setup({ delay: null }) };
}

const replaceButton = () => screen.findByRole('button', { name: 'Replace template' });

describe('TemplateReplaceDialog', () => {
  it('names the template and what replacing does to the document', async () => {
    renderDialog({ storedJq: false });
    expect(
      await screen.findByRole('dialog', { name: "Replace template 'notes'?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Replacing it rewrites the document/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep existing' })).toBeInTheDocument();
  });

  it('an uploaded jq file replaces the stored one and is what the replace sends', async () => {
    const { onReplace, user } = renderDialog({ jq: jqFile, storedJq: true });
    expect(await screen.findByText(/replaces its jq file\./)).toHaveTextContent(
      'The uploaded notes.jq replaces its jq file.',
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(jqFile.text);
  });

  it('an uploaded jq file becomes the jq file of a template that has none', async () => {
    renderDialog({ jq: jqFile, storedJq: false });
    expect(await screen.findByText(/becomes its jq file\./)).toHaveTextContent(
      'The uploaded notes.jq becomes its jq file.',
    );
  });

  it('with no jq file uploaded the stored one is kept by default', async () => {
    const { onReplace, user } = renderDialog({ storedJq: true });
    expect(await screen.findByText('Its jq file is kept.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Remove its jq file' })).not.toBeChecked();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(undefined);
  });

  it('ticking the removal (by keyboard) says so and makes the replace remove the file', async () => {
    const { onReplace, user } = renderDialog({ storedJq: true });
    const checkbox = await screen.findByRole('checkbox', { name: 'Remove its jq file' });
    checkbox.focus();
    await user.keyboard(' ');
    expect(checkbox).toBeChecked();
    expect(
      screen.getByText(
        'Its jq file is removed; the replace is refused while a program still calls its defs.',
      ),
    ).toBeInTheDocument();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(null);
  });

  it('says nothing about a jq file when neither the upload nor the stored template has one', async () => {
    const { onReplace, user } = renderDialog({ storedJq: false });
    await replaceButton();
    expect(screen.queryByText(/jq file/)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(undefined);
  });

  it('a refused replace (the library check 422) renders its message in the dialog', async () => {
    const { onReplace, onClose, user } = renderDialog({ storedJq: true });
    onReplace.mockRejectedValueOnce(new ApiError('jq: undefined def notes_count/0', 422));
    await user.click(await screen.findByRole('checkbox', { name: 'Remove its jq file' }));
    await clickWhenInteractable(user, await replaceButton());
    expect(await screen.findByText('jq: undefined def notes_count/0')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Replace template' })).toBeEnabled();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
