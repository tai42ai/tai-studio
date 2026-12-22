/** The details form sent by Enter in its name field: the focus stays there, one save goes out. */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { PresetsPage } from './PresetsPage';
import { detail, emptyMeta, fullProjection, renderWithProviders, versions } from './test-utils';

it('keeps the focus in the display name while Enter saves, and after a refusal', async () => {
  const user = userEvent.setup({ delay: null });
  const save = deferred<never>();
  const upsertToolMeta = vi.fn(() => save.promise);
  renderWithProviders(<PresetsPage search={{ preset: 'paris_weather' }} />, {
    projection: fullProjection(),
    client: {
      listPresets: vi.fn().mockResolvedValue([detail]),
      getPreset: vi.fn().mockResolvedValue(detail),
      listPresetVersions: vi.fn().mockResolvedValue(versions),
      listToolMeta: vi.fn().mockResolvedValue(emptyMeta),
      upsertToolMeta,
    },
  });
  const edit = await screen.findByRole('button', { name: 'Edit details for paris_weather' });
  await waitFor(() => {
    expect(edit).toBeEnabled();
  });
  await user.click(edit);
  const dialog = await screen.findByRole('dialog');
  const name = within(dialog).getByLabelText('Display name');
  await user.type(name, 'Paris{Enter}');
  expect(await within(dialog).findByRole('button', { name: 'Saving details…' })).toBeVisible();

  expect(name).not.toHaveAttribute('disabled');
  expect(name).toHaveAttribute('readonly');
  expect(name).toHaveFocus();
  await user.keyboard('x{Enter}');
  expect(name).toHaveValue('Paris');
  expect(upsertToolMeta).toHaveBeenCalledTimes(1);

  await act(async () => {
    save.reject(new ApiError('save refused', 409));
    await save.promise.catch(() => undefined);
  });
  expect(await within(dialog).findByText('save refused')).toBeInTheDocument();
  expect(name).not.toHaveAttribute('readonly');
  expect(name).toHaveFocus();
});
