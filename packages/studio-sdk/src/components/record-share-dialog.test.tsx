import type { ApiClient } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { deadCredential } from '../hooks/test-dead-credential';
import { UnauthorizedProvider } from '../hooks/useUnauthorized';
import { renderWithRefusalReaders } from '../test-listing-refusals';
import {
  RecordShareDialog,
  type RecordShareDialogProps,
  shareRefusalLine,
} from './record-share-dialog';

function renderDialog(
  overrides: Partial<RecordShareDialogProps> = {},
  onUnauthorized: () => void = () => undefined,
) {
  const api = {
    listPrincipals: vi.fn<ApiClient['listPrincipals']>(() =>
      Promise.resolve([
        {
          user_id: 'u-alice',
          display_name: 'Alice',
          kind: 'human',
          role: null,
          disabled: false,
          created_at: '2026-01-01T00:00:00Z',
          created_by: null,
        },
      ]),
    ),
  };
  const props: RecordShareDialogProps = {
    name: 'nightly',
    sharedWith: null,
    share: vi.fn(() => Promise.resolve({})),
    unshare: vi.fn(() => Promise.resolve({})),
    onLanded: vi.fn(() => Promise.resolve()),
    onFailed: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  renderWithRefusalReaders(
    <UnauthorizedProvider value={onUnauthorized}>
      <RecordShareDialog {...props} />
    </UnauthorizedProvider>,
    api,
  );
  return { props, api };
}

describe('RecordShareDialog', () => {
  it('carries the shared sentence alone where the host gives no lead', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Share nightly' })).toHaveAccessibleDescription(
      'Your sessions, files and connections are never shared.',
    );
  });

  it("offers the deployment's principals it reads to pick from", async () => {
    const { api } = renderDialog();
    await waitFor(() => {
      expect(api.listPrincipals).toHaveBeenCalledTimes(1);
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Named people' }));
    await user.click(await screen.findByRole('combobox', { name: 'Add a person' }));
    expect(await screen.findByRole('option', { name: 'Alice (u-alice)' })).toBeInTheDocument();
  });

  it("shares the record with everyone through the host's share act, reloads, then closes", async () => {
    const { props } = renderDialog();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(props.share).toHaveBeenCalledExactlyOnceWith('*');
    expect(props.onLanded).toHaveBeenCalledTimes(1);
  });

  it('keeps a refused share open with the route text', async () => {
    const { props } = renderDialog({
      share: vi.fn(() => Promise.reject(new Error('file docs/a.md is named by the deployment'))),
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    expect(
      await screen.findByText(/file docs\/a\.md is named by the deployment/),
    ).toBeInTheDocument();
    expect(props.onLanded).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('tells the host a refused write, for its seat once the dialog is gone', async () => {
    const refusal = new Error('the share store is unavailable');
    const { props } = renderDialog({ share: vi.fn(() => Promise.reject(refusal)) });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: 'share', error: refusal });
    });
  });

  it.each([
    ['share', null, 'Share'],
    ['unshare', '*', 'Unshare'],
  ] as const)(
    "hands a 401 of the %s act to the app's unauthorized handler, and to the host",
    async (act, sharedWith, button) => {
      const onUnauthorized = vi.fn();
      const dead = deadCredential();
      const { props } = renderDialog(
        { sharedWith, [act]: vi.fn(() => Promise.reject(dead)) },
        onUnauthorized,
      );
      await userEvent.setup().click(screen.getByRole('button', { name: button }));
      await waitFor(() => {
        expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: act, error: dead });
      });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(props.onClose).not.toHaveBeenCalled();
    },
  );

  it("unshares a shared record through the host's unshare act and closes", async () => {
    const { props } = renderDialog({ name: 'writer', sharedWith: '*' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(props.unshare).toHaveBeenCalledTimes(1);
    expect(props.onLanded).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['share', null, 'Share'],
    ['unshare', '*', 'Unshare'],
  ] as const)(
    "shows and reports a host's %s act that raises before it sends",
    async (act, sharedWith, button) => {
      const raised = new Error("non-canonical store key './a.md'");
      const { props } = renderDialog({
        sharedWith,
        [act]: () => {
          throw raised;
        },
      });
      await userEvent.setup().click(screen.getByRole('button', { name: button }));
      expect(await screen.findByText(/non-canonical store key/)).toBeInTheDocument();
      expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: act, error: raised });
      expect(props.onClose).not.toHaveBeenCalled();
    },
  );

  it('shows and reports a reload that raises after the write landed', async () => {
    const raised = new Error('the reload failed');
    const { props } = renderDialog({
      onLanded: () => {
        throw raised;
      },
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByText(/the reload failed/)).toBeInTheDocument();
    expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: 'share', error: raised });
    expect(props.onClose).not.toHaveBeenCalled();
  });
});

describe('shareRefusalLine', () => {
  it('names the refused write and the record on the page line', () => {
    const error = new Error('denied');
    expect(shareRefusalLine({ write: 'unshare', error }, 'schedule nightly')).toEqual({
      error,
      scope: 'unshare',
      about: 'unshare schedule nightly',
    });
  });
});
