import type { ApiClient, MeLimits, MeProjection } from '@tai42/api-client';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, writeSession } from '../hooks/test-write-session';
import type { SharedWith } from './ownership-badges';
import {
  RecordShareDialog,
  type RecordShareDialogProps,
  shareRefusalLine,
} from './record-share-dialog';

/** The caller's limits as the dialog reads them. */
const limitsWith = (shareWithEveryone: boolean) =>
  vi.fn(() => Promise.resolve({ share_with_everyone: shareWithEveryone } as MeLimits));

function renderDialog(
  overrides: Partial<RecordShareDialogProps> = {},
  {
    getMyLimits = limitsWith(true),
    projection = FULL_PROJECTION,
  }: {
    readonly getMyLimits?: ApiClient['getMyLimits'];
    readonly projection?: MeProjection;
  } = {},
) {
  const api = {
    getMyLimits,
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
  render(<RecordShareDialog {...props} />, { wrapper: writeSession(api, { projection }) });
  return { props, api };
}

describe('RecordShareDialog', () => {
  it('carries the shared sentence alone where the host gives no lead', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Share nightly' })).toHaveAccessibleDescription(
      'Your sessions and connections are never shared.',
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
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it.each([
    { act: 'share', before: null, after: '*', button: 'Share', unshareOffered: true },
    { act: 'unshare', before: '*', after: null, button: 'Unshare', unshareOffered: false },
  ] as const)(
    'reads the record again after a $act that landed and answered an error, and stays open on it',
    async ({ act, before, after, button, unshareOffered }) => {
      const onClose = vi.fn();
      function Host(): ReactNode {
        const [sharedWith, setSharedWith] = useState<SharedWith>(before);
        const failing = () => Promise.reject(new Error('the gateway timed out'));
        const landed = () => Promise.resolve({});
        return (
          <RecordShareDialog
            name="nightly"
            sharedWith={sharedWith}
            share={act === 'share' ? failing : landed}
            unshare={act === 'unshare' ? failing : landed}
            onLanded={() => {
              setSharedWith(after);
              return Promise.resolve();
            }}
            onFailed={vi.fn()}
            onClose={onClose}
          />
        );
      }
      render(<Host />, {
        wrapper: writeSession({
          getMyLimits: limitsWith(true),
          listPrincipals: vi.fn(() => Promise.resolve([])),
        }),
      });
      await userEvent.setup().click(screen.getByRole('button', { name: button }));

      expect(await screen.findByText(/the gateway timed out/)).toBeInTheDocument();
      expect(screen.queryAllByRole('button', { name: 'Unshare' })).toHaveLength(
        unshareOffered ? 1 : 0,
      );
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['share', null, 'Share'],
    ['unshare', '*', 'Unshare'],
  ] as const)(
    'tells the host a refused %s, for its seat once the dialog is gone',
    async (act, sharedWith, button) => {
      const refusal = new Error('the share store is unavailable');
      const { props } = renderDialog({ sharedWith, [act]: vi.fn(() => Promise.reject(refusal)) });
      await userEvent.setup().click(screen.getByRole('button', { name: button }));
      await waitFor(() => {
        expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: act, error: refusal });
      });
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

describe('RecordShareDialog: the choice of everyone', () => {
  const everyone = () => screen.getByRole('radio', { name: 'Everyone in this deployment' });
  const named = () => screen.getByRole('radio', { name: 'Named people' });

  it.each([
    {
      who: 'a key',
      projection: { ...FULL_PROJECTION, owner_user_id: 'u-alice' },
      getMyLimits: limitsWith(true),
      refusal: 'sharing with everyone is done signed in, not with a key',
    },
    {
      who: 'a member whose switch is off',
      projection: {
        ...FULL_PROJECTION,
        principal: { user_id: 'u-test', display_name: 'Alice', kind: 'human' as const },
      },
      getMyLimits: limitsWith(false),
      refusal: 'Alice may not share with everyone',
    },
  ])('is refused to $who with the words of the refusal', async ({ refusal, ...session }) => {
    renderDialog({}, session);
    await waitFor(() => {
      expect(everyone()).toHaveAccessibleDescription(refusal);
    });
    expect(everyone()).toHaveAttribute('aria-disabled', 'true');
    expect(named()).toBeChecked();
  });

  it.each([
    { when: 'while the limits are read', getMyLimits: () => new Promise<never>(() => undefined) },
    {
      when: 'where their read failed',
      getMyLimits: () => Promise.reject(new Error('limits are away')),
    },
  ])('is open $when', async ({ getMyLimits }) => {
    const { api } = renderDialog({}, { getMyLimits: vi.fn(getMyLimits) });
    await waitFor(() => {
      expect(api.getMyLimits).toHaveBeenCalledTimes(1);
    });
    expect(everyone()).not.toHaveAttribute('aria-disabled');
    expect(everyone()).toBeChecked();
  });

  it('is open with access control off', async () => {
    const { api } = renderDialog(
      {},
      {
        projection: { ...FULL_PROJECTION, access_control_enabled: false },
        getMyLimits: limitsWith(false),
      },
    );
    await waitFor(() => {
      expect(api.getMyLimits).toHaveBeenCalledTimes(1);
    });
    expect(everyone()).not.toHaveAttribute('aria-disabled');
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
