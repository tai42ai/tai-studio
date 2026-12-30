/** The Variables page's dialogs: what each shows and sends, and where its end is told. */
import { type ApiClient, ApiConflictError, ApiError, type Variable } from '@tai42/api-client';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { listing, pickAct, renderPage, rowOf, secretVariable, variable } from './test-utils';

const LINES = 'first line\n  second line\nlast line';

const field = (dialog: HTMLElement, name: 'Name' | 'Value'): HTMLElement =>
  within(dialog).getByRole('textbox', { name });
const button = (dialog: HTMLElement, name: string): HTMLElement =>
  within(dialog).getByRole('button', { name });

async function openCreate(user: UserEvent): Promise<HTMLElement> {
  await screen.findByRole('table');
  await user.click(await screen.findByRole('button', { name: 'Add variable…' }));
  return screen.findByRole('dialog', { name: 'Add variable' });
}

async function expectClosed(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('Add variable…', () => {
  it('sends the name and the text as typed, closes and reads the list again', async () => {
    const user = userEvent.setup();
    const items: Variable[] = [variable()];
    const createVariable = vi.fn<ApiClient['createVariable']>(() => {
      const made = secretVariable();
      items.push(made);
      return Promise.resolve(made);
    });
    renderPage(() => Promise.resolve({ items: [...items] }), { createVariable });
    const dialog = await openCreate(user);
    expect(field(dialog, 'Name')).toHaveAccessibleDescription(
      'Upper-case letters, digits and underscores, a letter first: API_KEY. It never changes.',
    );
    const secret = within(dialog).getByRole('checkbox', { name: 'Secret' });
    expect(secret).not.toBeChecked();
    expect(secret).toHaveAccessibleDescription('Encrypted. Never shown again — not to you.');
    expect(button(dialog, 'Create')).toBeDisabled();
    await user.type(field(dialog, 'Name'), 'API_KEY');
    await user.type(field(dialog, 'Value'), LINES);
    await user.click(secret);
    expect(field(dialog, 'Value')).toHaveValue(LINES);
    await user.click(button(dialog, 'Create'));
    await expectClosed();
    expect(createVariable).toHaveBeenCalledExactlyOnceWith({
      name: 'API_KEY',
      value: LINES,
      secret: true,
    });
    await rowOf('API_KEY');
  });

  it('shows a refused name under its field once, and keeps what was typed', async () => {
    const user = userEvent.setup();
    const text = 'variable API_KEY already exists';
    renderPage(listing(variable()), {
      createVariable: () =>
        Promise.reject(new ApiConflictError(text, { error: text, field: 'name' })),
    });
    const dialog = await openCreate(user);
    await user.type(field(dialog, 'Name'), 'API_KEY');
    await user.type(field(dialog, 'Value'), 'typed');
    await user.click(button(dialog, 'Create'));
    expect(await within(dialog).findAllByText(text)).toHaveLength(1);
    expect(field(dialog, 'Name')).toBeInvalid();
    expect(field(dialog, 'Name')).toHaveAccessibleDescription(new RegExp(text));
    expect(field(dialog, 'Value')).toHaveValue('typed');
  });

  it('shows any other refusal in the dialog', async () => {
    const user = userEvent.setup();
    renderPage(listing(variable()), {
      createVariable: () => Promise.reject(new ApiError('secrets are off here', 501)),
    });
    const dialog = await openCreate(user);
    await user.type(field(dialog, 'Name'), 'API_KEY');
    await user.click(button(dialog, 'Create'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('secrets are off here');
    expect(field(dialog, 'Name')).toBeValid();
  });

  it('says a refusal on the page once its dialog is gone, until the next opens', async () => {
    const user = userEvent.setup();
    const create = heldWrite();
    renderPage(listing(variable()), { createVariable: create.write });
    const dialog = await openCreate(user);
    await user.type(field(dialog, 'Name'), 'API_KEY');
    await user.click(button(dialog, 'Create'));
    await user.keyboard('{Escape}');
    await expectClosed();
    await create.refuse(new ApiError('the store is down', 503));
    const line = 'Could not create variable API_KEY: the store is down';
    expect(await screen.findByText(line)).toBeInTheDocument();
    await cancelDialog(await openCreate(user));
    expect(screen.queryByText(line)).toBeNull();
  });
});

describe('Edit…', () => {
  it('replaces a plain value from the one held, and says Saved.', async () => {
    const user = userEvent.setup();
    const replaceVariable = vi.fn<ApiClient['replaceVariable']>(() => Promise.resolve(variable()));
    const listVariables = listing(variable());
    renderPage(listVariables, { replaceVariable });
    const dialog = await pickAct(user, 'REPORT_REGION', 'Edit…');
    expect(field(dialog, 'Name')).toHaveValue('REPORT_REGION');
    expect(field(dialog, 'Name')).toHaveAttribute('readonly');
    const secret = within(dialog).getByRole('checkbox', { name: 'Secret' });
    expect(secret).toBeDisabled();
    expect(secret).not.toBeChecked();
    expect(field(dialog, 'Value')).toHaveValue('north');
    await user.clear(field(dialog, 'Value'));
    await user.type(field(dialog, 'Value'), LINES);
    await user.click(button(dialog, 'Save'));
    await expectClosed();
    expect(replaceVariable).toHaveBeenCalledExactlyOnceWith('REPORT_REGION', LINES);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(listVariables).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['Replace…', true],
    ['Enter value…', false],
  ])('opens a secret’s empty field on %s alone', async (label, has_value) => {
    const user = userEvent.setup();
    const replaceVariable = vi.fn<ApiClient['replaceVariable']>(() =>
      Promise.resolve(secretVariable()),
    );
    renderPage(listing(secretVariable({ has_value })), { replaceVariable });
    const dialog = await pickAct(user, 'API_KEY', 'Edit…');
    expect(within(dialog).getByRole('checkbox', { name: 'Secret' })).toBeChecked();
    expect(within(dialog).queryByRole('textbox', { name: 'Value' })).toBeNull();
    expect(button(dialog, 'Save')).toBeDisabled();
    await user.click(button(dialog, label));
    expect(field(dialog, 'Value')).toHaveValue('');
    expect(field(dialog, 'Value')).toHaveFocus();
    await user.keyboard('entered');
    await user.click(button(dialog, 'Save'));
    await expectClosed();
    expect(replaceVariable).toHaveBeenCalledExactlyOnceWith('API_KEY', 'entered');
  });

  it('keeps a refused save in its dialog', async () => {
    const user = userEvent.setup();
    renderPage(listing(variable()), {
      replaceVariable: () => Promise.reject(new ApiError('the store is down', 503)),
    });
    const dialog = await pickAct(user, 'REPORT_REGION', 'Edit…');
    await user.click(button(dialog, 'Save'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('the store is down');
    expect(screen.queryByText('Saved.')).toBeNull();
  });
});

describe('Delete', () => {
  it('says what fails, deletes and reads the list again', async () => {
    const user = userEvent.setup();
    const items = [variable(), secretVariable()];
    const deleteVariable = vi.fn<ApiClient['deleteVariable']>((name) => {
      items.pop();
      return Promise.resolve({ name });
    });
    renderPage(() => Promise.resolve({ items: [...items] }), { deleteVariable });
    const dialog = await pickAct(user, 'API_KEY', 'Delete');
    expect(
      within(dialog).getByText('Code tools that read API_KEY fail at their next call.'),
    ).toBeInTheDocument();
    await user.click(button(dialog, 'Delete'));
    await expectClosed();
    expect(deleteVariable).toHaveBeenCalledExactlyOnceWith('API_KEY');
    await waitFor(() => {
      expect(screen.queryByText('API_KEY')).toBeNull();
    });
    await rowOf('REPORT_REGION');
  });

  it('keeps a refused delete in its dialog', async () => {
    const user = userEvent.setup();
    const text = 'variable REPORT_REGION is not yours or does not exist';
    renderPage(listing(variable()), {
      deleteVariable: () => Promise.reject(new ApiError(text, 404)),
    });
    const dialog = await pickAct(user, 'REPORT_REGION', 'Delete');
    await user.click(button(dialog, 'Delete'));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
  });
});

describe('Share…', () => {
  it('shares with everyone and reads the list again', async () => {
    const user = userEvent.setup();
    let shared = false;
    const shareVariable = vi.fn<ApiClient['shareVariable']>((name) => {
      shared = true;
      return Promise.resolve({ name, visibility: 'shared', shared_with: '*' });
    });
    renderPage(() => Promise.resolve({ items: [variable({ shared_with: shared ? '*' : null })] }), {
      shareVariable,
    });
    const dialog = await pickAct(user, 'REPORT_REGION', 'Share…');
    expect(dialog).toHaveAccessibleName('Share REPORT_REGION');
    await user.click(button(dialog, 'Share'));
    await expectClosed();
    expect(shareVariable).toHaveBeenCalledExactlyOnceWith('REPORT_REGION', { with: '*' });
    expect(within(await rowOf('REPORT_REGION')).getByText('Shared')).toBeInTheDocument();
  });

  it('unshares, a refusal kept in the dialog', async () => {
    const user = userEvent.setup();
    const unshareVariable = vi.fn<ApiClient['unshareVariable']>(() =>
      Promise.reject(new ApiError('the store is down', 503)),
    );
    renderPage(listing(variable({ shared_with: '*' })), { unshareVariable });
    const dialog = await pickAct(user, 'REPORT_REGION', 'Share…');
    await user.click(button(dialog, 'Unshare'));
    expect(await within(dialog).findByText(/the store is down/)).toBeInTheDocument();
    expect(unshareVariable).toHaveBeenCalledExactlyOnceWith('REPORT_REGION');
  });
});
