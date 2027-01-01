/** What stands in the form's place until the publishing facts are there. */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PublishingFormDialog } from './PublishingFormDialog';
import { publishingFacts, renderWithProviders } from './test-utils';

function renderDialog(getPublishing: ApiClient['getPublishing']) {
  const onClose = vi.fn();
  renderWithProviders(
    <PublishingFormDialog title="A form" onClose={onClose}>
      {(facts) => <p>under {facts.domain}</p>}
    </PublishingFormDialog>,
    { client: { getPublishing } },
  );
  return { onClose };
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('PublishingFormDialog', () => {
  it('is a skeleton with Cancel until the facts are read', () => {
    renderDialog(() => new Promise(() => undefined));
    expect(screen.getByTestId('publishing-form-loading')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('is the off note in the server’s words, with Cancel alone, while publishing is off', async () => {
    const text = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
    const { onClose } = renderDialog(() =>
      Promise.reject(new ApiError(text, 501, 'publishing-not-configured')),
    );
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    const [cancel, ...others] = within(screen.getByRole('dialog')).getAllByRole('button');
    expect(others).toEqual([]);
    expect(cancel).toHaveAccessibleName('Cancel');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('draws the form once a failed read is retried', async () => {
    const user = userEvent.setup();
    renderDialog(
      vi
        .fn<ApiClient['getPublishing']>()
        .mockRejectedValueOnce(new ApiError('store down', 503))
        .mockResolvedValue(publishingFacts()),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('store down');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('under example.com')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
