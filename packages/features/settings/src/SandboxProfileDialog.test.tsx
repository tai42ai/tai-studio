import { ApiError, type SandboxProfile } from '@tai42/api-client';
import { sandboxProfile } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SandboxProfileDialog } from './SandboxProfileDialog';
import { pageClient, sandboxInfo } from './test-settings-page';
import { fullProjection, renderWithProviders } from './test-utils';

const STORED = sandboxProfile({
  name: 'large',
  description: 'For builds',
  network: 'internal',
  cpu: 2.5,
  memory_mb: 4096,
  disk_class: 'fast',
  idle_seconds: 600,
});

function renderDialog(over: Parameters<typeof pageClient>[0] = {}, profile?: SandboxProfile) {
  const ends = { onSaved: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
  renderWithProviders(
    <SandboxProfileDialog {...(profile === undefined ? {} : { profile })} {...ends} />,
    { client: pageClient(over), projection: fullProjection() },
  );
  return ends;
}

const setup = () => userEvent.setup({ pointerEventsCheck: 0 });
const text = (name: string) => screen.getByRole('textbox', { name });
const number = (name: string) => screen.getByRole('spinbutton', { name });
const press = (user: ReturnType<typeof setup>, name: string) =>
  user.click(screen.getByRole('button', { name }));

/** The network select once its tiers are read. */
async function network(): Promise<HTMLElement> {
  const select = screen.getByRole('combobox', { name: 'Network' });
  await waitFor(() => {
    expect(select).toBeEnabled();
  });
  return select;
}

/** The network's options, the list opened. */
async function networkOptions(user: ReturnType<typeof setup>): Promise<(string | null)[]> {
  await user.click(await network());
  return screen.getAllByRole('option').map((option) => option.textContent);
}

describe('SandboxProfileDialog: adding', () => {
  it('opens blank but for the idle time, each field with its help and placeholder', async () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Add a sandbox profile' })).toBeInTheDocument();
    expect(text('Name')).toHaveValue('');
    expect(text('Name')).toHaveAccessibleDescription(
      'Letters, digits, _ and -, at most 64. It never changes.',
    );
    expect(await network()).toHaveTextContent("The most the person's reach allows");
    expect(number('CPU')).toHaveAttribute('placeholder', 'Provider default');
    expect(number('Memory (MiB)')).toHaveAttribute('placeholder', 'Provider default');
    expect(text('Disk class')).toHaveAttribute('placeholder', 'Provider default');
    expect(text('Disk class')).toHaveAccessibleDescription("A class named on the provider's page.");
    expect(number('Idle (seconds)')).toHaveValue(1800);
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  it('sends the blanks as not set', async () => {
    const user = setup();
    const createSandboxProfile = vi.fn().mockResolvedValue(STORED);
    const { onSaved, onClose } = renderDialog({ createSandboxProfile });
    await user.type(text('Name'), 'tiny');
    await press(user, 'Create');
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(createSandboxProfile).toHaveBeenCalledWith({
      name: 'tiny',
      description: '',
      network: null,
      cpu: null,
      memory_mb: null,
      disk_class: null,
      idle_seconds: 1800,
    });
  });

  it('sends every value typed and picked, by keyboard alone', async () => {
    const user = setup();
    const createSandboxProfile = vi.fn().mockResolvedValue(STORED);
    renderDialog({ createSandboxProfile });
    await user.type(text('Name'), 'tiny');
    await user.type(text('Description'), 'For checks');
    (await network()).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('option', { name: 'internal' });
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await user.type(number('CPU'), '0.5');
    await user.type(number('Memory (MiB)'), '512');
    await user.type(text('Disk class'), 'slow');
    await user.clear(number('Idle (seconds)'));
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
    await user.type(number('Idle (seconds)'), '60{Enter}');
    await waitFor(() => {
      expect(createSandboxProfile).toHaveBeenCalledWith({
        name: 'tiny',
        description: 'For checks',
        network: 'internal',
        cpu: 0.5,
        memory_mb: 512,
        disk_class: 'slow',
        idle_seconds: 60,
      });
    });
  });
});

describe('SandboxProfileDialog: the network', () => {
  it('offers the tiers the provider enforces up to the ceiling', async () => {
    renderDialog({ getSandbox: () => Promise.resolve(sandboxInfo('internal')) });
    expect(await networkOptions(setup())).toEqual([
      "The most the person's reach allows",
      'none',
      'internal',
    ]);
  });

  it('leaves out a tier the provider does not enforce', async () => {
    renderDialog({
      getSandbox: () => Promise.resolve({ ...sandboxInfo(), tiers_enforced: ['none', 'egress'] }),
    });
    expect(await networkOptions(setup())).toEqual([
      "The most the person's reach allows",
      'none',
      'egress',
    ]);
  });

  it('keeps the stored tier the ceiling no longer allows', async () => {
    renderDialog({ getSandbox: () => Promise.resolve(sandboxInfo('none')) }, STORED);
    expect(await network()).toHaveTextContent('internal');
  });

  it('says its failed read in its place, with Retry', async () => {
    const getSandbox = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('sandbox down', 502))
      .mockResolvedValue(sandboxInfo());
    renderDialog({ getSandbox }, STORED);
    expect(await screen.findByText('sandbox down')).toBeInTheDocument();
    await press(setup(), 'Retry');
    expect(await screen.findByRole('combobox', { name: 'Network' })).toHaveTextContent('internal');
  });
});

describe('SandboxProfileDialog: editing', () => {
  it('opens filled, the name read-only, and clears what is emptied', async () => {
    const user = setup();
    const editSandboxProfile = vi.fn().mockResolvedValue(STORED);
    renderDialog({ editSandboxProfile }, STORED);
    expect(screen.getByRole('dialog', { name: 'Edit large' })).toBeInTheDocument();
    expect(text('Name')).toHaveValue('large');
    expect(text('Name')).toHaveAttribute('readonly');
    expect(await network()).toHaveTextContent('internal');
    expect(number('CPU')).toHaveValue(2.5);
    expect(number('Memory (MiB)')).toHaveValue(4096);
    expect(number('Idle (seconds)')).toHaveValue(600);
    await user.clear(text('Description'));
    await user.clear(number('CPU'));
    await user.clear(number('Memory (MiB)'));
    await user.clear(text('Disk class'));
    await user.click(await network());
    await user.click(
      await screen.findByRole('option', { name: "The most the person's reach allows" }),
    );
    await press(user, 'Save');
    await waitFor(() => {
      expect(editSandboxProfile).toHaveBeenCalledWith('large', {
        description: '',
        network: null,
        cpu: null,
        memory_mb: null,
        disk_class: null,
        idle_seconds: 600,
      });
    });
  });
});

describe('SandboxProfileDialog: a refusal', () => {
  const refusal = (message: string, field?: string) =>
    new ApiError(message, 400, undefined, undefined, {
      error: message,
      ...(field === undefined ? {} : { field }),
    });

  it.each([
    ['name', 'sandbox profile large already exists', () => text('Name')],
    ['cpu', 'Input should be greater than 0', () => number('CPU')],
    [
      'network',
      'network egress is above the deployment ceiling none',
      () => screen.getByRole('combobox', { name: 'Network' }),
    ],
  ])('naming %s shows under its field alone', async (field, message, control) => {
    const user = setup();
    const { onSaved, onFailed, onClose } = renderDialog({
      createSandboxProfile: vi.fn().mockRejectedValue(refusal(message, field)),
    });
    await user.type(text('Name'), 'large');
    await press(user, 'Create');
    expect(await screen.findAllByText(message)).toHaveLength(1);
    expect(control()).toBeInvalid();
    expect(control()).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(onFailed).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('naming no field shows once, under the form, the draft kept', async () => {
    const user = setup();
    renderDialog({ createSandboxProfile: vi.fn().mockRejectedValue(refusal('no store')) });
    await user.type(text('Name'), 'large');
    await press(user, 'Create');
    expect(await screen.findByRole('alert')).toHaveTextContent('no store');
    expect(text('Name')).toHaveValue('large');
    expect(text('Name')).toBeValid();
  });
});
