/** TEXT mode's "Upload" over its own write: it keeps the focus and uploads once. */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import { fullProjection, renderWithProviders } from './test-utils';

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
