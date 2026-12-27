/**
 * Two principal acts that each land with their completion owed, the second answered before the
 * reads of the first have ended: the text of the second stands in the place of the first's, and
 * beside it where the two are said in different places.
 */
import { completionOwed, heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { pageClient, ROBOT } from './test-settings-page';
import { fullProjection, renderWithProviders } from './test-utils';

const FIRST = 'the first act landed; its enforcement was not refreshed';
const SECOND = 'the second act landed; its enforcement was not refreshed';

const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

async function press(name: string): Promise<void> {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await user.click(button);
}

async function pick(label: string, option: string): Promise<void> {
  await user.click(await screen.findByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function fillPrincipal(name: string): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Display name' }), name);
  await pick('Role', 'viewer');
  await press('Create principal');
}

/** The page on `tab`, every read of the principals after the opening one held until `release`. */
async function pageOn(tab: string, writes: Parameters<typeof pageClient>[0]) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const listPrincipals = vi
    .fn()
    .mockResolvedValueOnce([ROBOT])
    .mockImplementation(() => held.then(() => [ROBOT]));
  renderWithProviders(<SettingsPage search={{}} />, {
    client: pageClient({ listPrincipals, ...writes }),
    projection: fullProjection(),
  });
  await user.click(await screen.findByRole('tab', { name: tab }));
  return { release };
}

const owingTwice = () =>
  vi
    .fn()
    .mockRejectedValueOnce(completionOwed(FIRST))
    .mockRejectedValueOnce(completionOwed(SECOND));

describe('SettingsPage: two principal acts that land with their completion owed', () => {
  async function disableRobot(): Promise<void> {
    await press('Actions for Robot');
    await user.click(await screen.findByRole('menuitem', { name: 'Disable' }));
    await press('Disable');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  }

  it("says the second of two acts on a principal's row", async () => {
    const { release } = await pageOn('Service principals', { updatePrincipal: owingTwice() });
    await disableRobot();
    await disableRobot();
    release();

    expect(await screen.findByText(SECOND)).toBeInTheDocument();
    expect(screen.queryByText(FIRST)).toBeNull();
  });

  it("says a row's act over a create on the same tab before it", async () => {
    const { release } = await pageOn('Service principals', {
      createPrincipal: vi.fn().mockRejectedValue(completionOwed(FIRST)),
      updatePrincipal: vi.fn().mockRejectedValue(completionOwed(SECOND)),
    });
    await press('Create a service principal');
    await fillPrincipal('Bot');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await disableRobot();
    release();

    expect(await screen.findByText(SECOND)).toBeInTheDocument();
    expect(screen.queryByText(FIRST)).toBeNull();
  });

  /** The key dialog after its owner picker has created two principals, each owed. */
  async function createTwoOwners() {
    const page = await pageOn('API keys', { createPrincipal: owingTwice() });
    await press('Create key');
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    for (const name of ['Bot', 'Relay']) {
      await pick('Principal', 'Create a service principal…');
      await fillPrincipal(name);
      await waitFor(() => {
        expect(
          within(dialog).queryByRole('form', { name: 'Create a service principal' }),
        ).toBeNull();
      });
    }
    return { ...page, dialog };
  }

  it('says the second of two creates of the key dialog in that dialog', async () => {
    const { release, dialog } = await createTwoOwners();
    release();

    expect(await within(dialog).findByText(SECOND)).toBeInTheDocument();
    expect(screen.queryByText(FIRST)).toBeNull();
  });

  it('says the second of two creates of the key dialog on the page once that dialog is gone', async () => {
    const { release } = await createTwoOwners();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    release();

    expect(await screen.findByText(SECOND)).toBeInTheDocument();
    expect(screen.queryByText(FIRST)).toBeNull();
  });

  it('says a later act over a create of the key dialog that was answered after that dialog closed', async () => {
    const create = heldWrite();
    const { release } = await pageOn('API keys', {
      createPrincipal: create.write,
      updatePrincipal: vi.fn().mockRejectedValue(completionOwed(SECOND)),
    });
    await press('Create key');
    await pick('Principal', 'Create a service principal…');
    await fillPrincipal('Bot');
    await waitFor(() => {
      expect(create.write).toHaveBeenCalledTimes(1);
    });
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('tab', { name: 'Service principals' }));
    await screen.findByRole('button', { name: 'Actions for Robot' });
    await create.refuse(completionOwed(FIRST));
    await disableRobot();
    release();

    expect(await screen.findByText(SECOND)).toBeInTheDocument();
    expect(screen.queryByText(FIRST)).toBeNull();
  });

  /** The key dialog, a service principal's create sent from its owner picker. */
  async function sendOwner(name: string): Promise<HTMLElement> {
    await press('Create key');
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    await pick('Principal', 'Create a service principal…');
    await fillPrincipal(name);
    return dialog;
  }

  async function leaveDialog(): Promise<void> {
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  }

  /** The first text is the page's while `dialog` says the second, and stands once it is closed. */
  async function expectBothSaid(dialog: HTMLElement): Promise<void> {
    expect(await within(dialog).findByText(SECOND)).toBeInTheDocument();
    expect(await screen.findByText(FIRST)).toBeInTheDocument();
    expect(within(dialog).queryByText(FIRST)).toBeNull();
    await leaveDialog();
    expect(screen.getByText(FIRST)).toBeInTheDocument();
    expect(screen.queryByText(SECOND)).toBeNull();
  }

  it('says on the page a create whose key dialog is gone, beside one the next key dialog says', async () => {
    const first = heldWrite();
    const { release } = await pageOn('API keys', {
      createPrincipal: vi
        .fn()
        .mockImplementationOnce(first.write)
        .mockRejectedValueOnce(completionOwed(SECOND)),
    });
    await sendOwner('Bot');
    await waitFor(() => {
      expect(first.write).toHaveBeenCalledTimes(1);
    });
    await leaveDialog();
    await press('Create key');
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    await pick('Principal', 'Create a service principal…');
    await first.refuse(completionOwed(FIRST));
    await fillPrincipal('Relay');
    await waitFor(() => {
      expect(within(dialog).queryByRole('form', { name: 'Create a service principal' })).toBeNull();
    });
    release();

    await expectBothSaid(dialog);
  });

  it('says both creates of two key dialogs where both were sent before either answer', async () => {
    const first = heldWrite();
    const second = heldWrite();
    const { release } = await pageOn('API keys', {
      createPrincipal: vi
        .fn()
        .mockImplementationOnce(first.write)
        .mockImplementationOnce(second.write),
    });
    await sendOwner('Bot');
    await waitFor(() => {
      expect(first.write).toHaveBeenCalledTimes(1);
    });
    await leaveDialog();
    const dialog = await sendOwner('Relay');
    await waitFor(() => {
      expect(second.write).toHaveBeenCalledTimes(1);
    });
    await first.refuse(completionOwed(FIRST));
    await second.refuse(completionOwed(SECOND));
    release();

    await expectBothSaid(dialog);
  });

  it("says a row's act answered after its tab was left, beside a create the key dialog says", async () => {
    const disable = heldWrite();
    const { release } = await pageOn('Service principals', {
      updatePrincipal: disable.write,
      createPrincipal: vi.fn().mockRejectedValue(completionOwed(SECOND)),
    });
    await press('Actions for Robot');
    await user.click(await screen.findByRole('menuitem', { name: 'Disable' }));
    await press('Disable');
    await waitFor(() => {
      expect(disable.write).toHaveBeenCalledTimes(1);
    });
    await leaveDialog();
    await user.click(await screen.findByRole('tab', { name: 'API keys' }));
    await press('Create key');
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    await pick('Principal', 'Create a service principal…');
    await disable.refuse(completionOwed(FIRST));
    await fillPrincipal('Bot');
    await waitFor(() => {
      expect(within(dialog).queryByRole('form', { name: 'Create a service principal' })).toBeNull();
    });
    release();

    await expectBothSaid(dialog);
  });
});
