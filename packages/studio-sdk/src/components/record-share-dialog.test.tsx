import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import type { PrincipalListQuery } from './principal-picker';
import { RecordShareDialog, type RecordShareDialogProps } from './record-share-dialog';

const PRINCIPALS: PrincipalListQuery = {
  data: [{ user_id: 'u-alice', display_name: 'Alice' }],
  isPending: false,
  isError: false,
  isSuccess: true,
  error: null,
  refetch: vi.fn(),
};

function renderDialog(overrides: Partial<RecordShareDialogProps> = {}) {
  const props: RecordShareDialogProps = {
    name: 'nightly',
    sharedWith: null,
    principals: PRINCIPALS,
    share: vi.fn(() => Promise.resolve({})),
    unshare: vi.fn(() => Promise.resolve({})),
    onLanded: vi.fn(() => Promise.resolve()),
    onClose: vi.fn(),
    ...overrides,
  };
  renderWithRefusalReaders(<RecordShareDialog {...props} />);
  return props;
}

describe('RecordShareDialog', () => {
  it('carries the shared sentence alone where the kind has no lead', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Share nightly' })).toHaveAccessibleDescription(
      'Your sessions, files and connections are never shared.',
    );
  });

  it('shares with everyone, reloads, then closes', async () => {
    const props = renderDialog();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(props.share).toHaveBeenCalledWith('*');
    expect(props.onLanded).toHaveBeenCalledTimes(1);
  });

  it('keeps a refused share open with the route text', async () => {
    const props = renderDialog({
      share: vi.fn(() => Promise.reject(new Error('file docs/a.md is named by the deployment'))),
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    expect(
      await screen.findByText(/file docs\/a\.md is named by the deployment/),
    ).toBeInTheDocument();
    expect(props.onLanded).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('unshares a shared record and closes', async () => {
    const props = renderDialog({ sharedWith: '*' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(props.unshare).toHaveBeenCalledTimes(1);
  });
});
