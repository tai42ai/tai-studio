/**
 * The hook and trigger-link rows' ownership: the visibility and Disabled badges, the
 * owner's acts (another person's row offers none), and the share each sends.
 */
import { ApiError } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HooksList } from './HooksList';
import {
  accountSessionProjection,
  fullProjection,
  hook,
  renderWithProviders,
  scopedProjection,
  triggerLink,
} from './test-utils';
import { TriggerLinksList } from './TriggerLinksList';

const rowOf = async (name: string): Promise<HTMLElement> => {
  const row = (await screen.findByText(name)).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
};

const hookListing = (...items: ReturnType<typeof hook>[]) =>
  vi.fn().mockResolvedValue({ items, total: items.length, trigger_auth: {} });

describe('HooksList — ownership', () => {
  it("badges visibility and Disabled, and offers the owner's acts on their hook alone", async () => {
    renderWithProviders(<HooksList lineEnds={unheldLineEnds} topic="" />, {
      client: {
        listHooks: hookListing(
          hook({ name: 'mine' }),
          hook({ name: 'theirs', owner: 'bob', shared_with: ['alice'], enabled: false }),
        ),
      },
      projection: accountSessionProjection(),
    });

    const mine = await rowOf('mine');
    expect(within(mine).getByText('Private')).toBeInTheDocument();
    for (const act of ['Edit', 'Share', 'Delete']) {
      expect(within(mine).getByRole('button', { name: `${act} hook mine` })).toBeInTheDocument();
    }
    const theirs = await rowOf('theirs');
    expect(within(theirs).getByText('Shared with 1')).toBeInTheDocument();
    expect(within(theirs).getByText('Disabled')).toBeInTheDocument();
    expect(within(theirs).queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers an owner whose role only reads hooks no act', async () => {
    renderWithProviders(<HooksList lineEnds={unheldLineEnds} topic="" />, {
      client: { listHooks: hookListing(hook({ name: 'mine' })) },
      projection: accountSessionProjection({ routes: [{ path: '/api/hooks', methods: ['GET'] }] }),
    });

    expect(within(await rowOf('mine')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shares a hook with everyone, then reloads the hooks', async () => {
    const user = userEvent.setup();
    const shareHook = vi.fn().mockResolvedValue({});
    const listHooks = hookListing(hook({ name: 'mine' }));
    renderWithProviders(<HooksList lineEnds={unheldLineEnds} topic="" />, {
      client: {
        listHooks,
        shareHook,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: accountSessionProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share hook mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(shareHook).toHaveBeenCalledWith('mine', { with: '*' });
    });
    await waitFor(() => {
      expect(listHooks).toHaveBeenCalledTimes(2);
    });
  });

  it('reads a hook as shared after a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderWithProviders(<HooksList lineEnds={unheldLineEnds} topic="" />, {
      client: {
        listHooks: vi.fn(() =>
          Promise.resolve({
            items: [hook({ name: 'mine', shared_with: landed ? '*' : null })],
            total: 1,
            topic_verifiers: {},
            trigger_auth: {},
          }),
        ),
        shareHook: vi.fn(() => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        }),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: accountSessionProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share hook mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(within(await rowOf('mine')).getByText('Shared')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Share hook mine' }));
    const reopened = await screen.findByRole('dialog', { name: 'Share mine' });
    expect(within(reopened).getByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared hook through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareHook = vi.fn().mockResolvedValue({});
    renderWithProviders(<HooksList lineEnds={unheldLineEnds} topic="" />, {
      client: {
        listHooks: hookListing(hook({ name: 'mine', shared_with: '*' })),
        unshareHook,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: accountSessionProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share hook mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareHook).toHaveBeenCalledExactlyOnceWith('mine');
    });
  });
});

describe('TriggerLinksList — ownership', () => {
  it("offers Share… and Revoke on the caller's link and none on another person's", async () => {
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi.fn().mockResolvedValue({
          items: [
            triggerLink({ name: 'mine' }),
            triggerLink({ name: 'theirs', owner: 'bob', shared_with: '*', enabled: false }),
          ],
          total: 2,
        }),
      },
      projection: fullProjection(),
    });

    const mine = await rowOf('mine');
    expect(
      within(mine).getByRole('button', { name: 'Share trigger link mine' }),
    ).toBeInTheDocument();
    expect(
      within(mine).getByRole('button', { name: 'Revoke trigger link mine' }),
    ).toBeInTheDocument();
    const theirs = await rowOf('theirs');
    expect(within(theirs).getByText('Shared')).toBeInTheDocument();
    expect(within(theirs).getByText('Disabled')).toBeInTheDocument();
    expect(within(theirs).queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers an owner whose role only reads trigger links no act', async () => {
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi
          .fn()
          .mockResolvedValue({ items: [triggerLink({ name: 'mine' })], total: 1 }),
      },
      projection: scopedProjection({
        routes: [{ path: '/api/hooks/trigger-links', methods: ['GET'] }],
      }),
    });

    expect(within(await rowOf('mine')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shares a trigger link with everyone through its share door', async () => {
    const user = userEvent.setup();
    const shareTriggerLink = vi.fn().mockResolvedValue({});
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi
          .fn()
          .mockResolvedValue({ items: [triggerLink({ name: 'mine' })], total: 1 }),
        shareTriggerLink,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share trigger link mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(shareTriggerLink).toHaveBeenCalledWith('mine', { with: '*' });
    });
  });

  it('reads a trigger link as shared after a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi.fn(() =>
          Promise.resolve({
            items: [triggerLink({ name: 'mine', shared_with: landed ? '*' : null })],
            total: 1,
          }),
        ),
        shareTriggerLink: vi.fn(() => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        }),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share trigger link mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(within(await rowOf('mine')).getByText('Shared')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Share trigger link mine' }));
    const reopened = await screen.findByRole('dialog', { name: 'Share mine' });
    expect(within(reopened).getByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared trigger link through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareTriggerLink = vi.fn().mockResolvedValue({});
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi.fn().mockResolvedValue({
          items: [triggerLink({ name: 'mine', shared_with: '*' })],
          total: 1,
        }),
        unshareTriggerLink,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      projection: fullProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Share trigger link mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareTriggerLink).toHaveBeenCalledExactlyOnceWith('mine');
    });
  });
});
