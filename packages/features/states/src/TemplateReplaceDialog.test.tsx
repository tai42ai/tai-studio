/**
 * The template Replace confirm: what it says about the template's jq file in each case, the jq
 * choice it hands the replace (the uploaded text, kept, or removed), the keyboard path to the
 * removal checkbox, a failed replace rendering in place, and the migration program of a
 * document that narrows an attached state's schema.
 */
import { ApiError } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  badProgram,
  migrationFailed,
  narrows,
  NARROWS_MESSAGE,
  PROGRAM_MESSAGE,
} from './migration-refusals-fixtures';
import type { PendingTemplateReplace } from './state-template-upload';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';
import {
  clickWhenInteractable,
  expectCancelHeld,
  heldWrite,
  renderWithProviders,
} from './test-utils';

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
      writeEnds={unheldLineEnds}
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
    expect(screen.getByText(/Replacing it rewrites the document/)).toHaveTextContent(
      'A template named notes exists. Replacing it rewrites the document and re-validates the attached states; their records keep their values unless a migration program rewrites them.',
    );
    expect(screen.getByRole('button', { name: 'Keep existing' })).toBeInTheDocument();
  });

  it('an uploaded jq file replaces the stored one and is what the replace sends', async () => {
    const { onReplace, user } = renderDialog({ jq: jqFile, storedJq: true });
    expect(await screen.findByText(/replaces its jq file\./)).toHaveTextContent(
      'The uploaded notes.jq replaces its jq file.',
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(jqFile.text, undefined);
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
    expect(onReplace).toHaveBeenCalledWith(undefined, undefined);
  });

  it('ticking the removal (by keyboard) says so and makes the replace remove the file', async () => {
    const { onReplace, user } = renderDialog({ storedJq: true });
    const checkbox = await screen.findByRole('checkbox', { name: 'Remove its jq file' });
    checkbox.focus();
    await user.keyboard(' ');
    expect(checkbox).toBeChecked();
    expect(
      screen.getByText(
        'Its jq file is removed; any other program that still calls its defs fails at its next run.',
      ),
    ).toBeInTheDocument();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(null, undefined);
  });

  it('says nothing about a jq file when neither the upload nor the stored template has one', async () => {
    const { onReplace, user } = renderDialog({ storedJq: false });
    await replaceButton();
    expect(screen.queryByText(/jq file/)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await clickWhenInteractable(user, await replaceButton());
    expect(onReplace).toHaveBeenCalledWith(undefined, undefined);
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

  it('holds Keep existing while the replace runs', async () => {
    const { onReplace, user } = renderDialog({ storedJq: false });
    const held = heldWrite();
    onReplace.mockImplementation(held.write);
    await expectCancelHeld(user, 'Replace template', held, 'Keep existing');
  });

  it('says what the program reads in a template replace', async () => {
    const { user } = renderDialog({ storedJq: false });
    await user.click(await screen.findByText('Migration program · none'));
    expect(screen.getByLabelText('Migration program')).toHaveAccessibleDescription(
      "A jq program that rewrites the template's subtree in every stored record of each attached state. It reads the subtree as ., the record's subject as $subject, the attachment's parameters as $parameters and its declarations as $declarations. Nothing changes unless every record fits the new schema.",
    );
  });

  it('a narrowing refusal names the state, opens the program and moves focus to it', async () => {
    const { onReplace, user } = renderDialog({ jq: jqFile, storedJq: true });
    onReplace.mockRejectedValueOnce(narrows());
    await clickWhenInteractable(user, await replaceButton());
    const refusal = await screen.findByText(NARROWS_MESSAGE);
    const section = screen.getByTestId('migration-program');
    expect(section).toHaveAttribute('open');
    expect(refusal.compareDocumentPosition(section)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('Migration program · none')).toHaveFocus();

    fireEvent.change(screen.getByLabelText('Migration program'), {
      target: { value: 'del(.draft)' },
    });
    await clickWhenInteractable(user, await replaceButton());
    await waitFor(() => {
      expect(onReplace).toHaveBeenLastCalledWith(jqFile.text, { program: 'del(.draft)' });
    });
  });

  it('a failed program names the state and the record and stays in the field', async () => {
    const { onReplace, user } = renderDialog({ storedJq: false });
    onReplace.mockRejectedValueOnce(migrationFailed());
    await user.click(await screen.findByText('Migration program · none'));
    fireEvent.change(screen.getByLabelText('Migration program'), { target: { value: '.' } });
    await clickWhenInteractable(user, await replaceButton());
    expect(
      await screen.findByText(
        'Migration failed on state profile, subject thread t-1 · agent assistant: title is required. Nothing was changed.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Migration program')).toHaveValue('.');
  });

  it('shows a program that does not compile once, on the field', async () => {
    const { onReplace, user } = renderDialog({ storedJq: false });
    onReplace.mockRejectedValueOnce(badProgram());
    await clickWhenInteractable(user, await replaceButton());
    const message = await screen.findByText(PROGRAM_MESSAGE);
    expect(screen.getByTestId('migration-program')).toContainElement(message);
    expect(screen.getAllByText(PROGRAM_MESSAGE)).toHaveLength(1);
  });
});
