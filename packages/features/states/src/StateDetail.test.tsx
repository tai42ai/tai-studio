/**
 * The per-state detail: the header (name, description, subject-kind badges), the tab
 * switch (navigating `?tab=`), the Delete-state danger flow, and the not-found / OFF
 * branches of the composite read.
 */
import { ApiError, apiRoutes } from '@tai42/api-client';
import { refocusWindow, settleReads, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StateDetail } from './StateDetail';
import {
  clickWhenInteractable,
  expectCancelHeld,
  fullProjection,
  grantedProjection,
  heldWrite,
  renderWithFullAccess,
  renderWithProviders,
  sharedByAnother,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function detail(over: Record<string, unknown> = {}) {
  return {
    name: 'profile',
    description: 'A person profile',
    schema: { type: 'object' },
    subject_kinds: ['person', 'thread'],
    default_subject_kind: 'person',
    retention_days: null,
    effective_schema: { type: 'object' },
    regimes: [],
    attachments: [],
    updated_at: null,
    ...unsharedOwnership,
    ...over,
  };
}

function client(over: Partial<StubApiClient> = {}): StubApiClient {
  return {
    getState: vi.fn().mockResolvedValue(detail()),
    getStateStats: vi.fn().mockResolvedValue({ records: 0 }),
    ...over,
  };
}

/** Each route an act of the detail writes. */
const ALL_WRITES = [
  apiRoutes.put_api_states_name,
  apiRoutes.delete_api_states_name,
  apiRoutes.post_api_states_name_share,
].map(({ path, method }) => ({ path, methods: [method] }));

describe('StateDetail', () => {
  it('renders the header and the default Declaration tab', async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client(),
    });
    expect(await screen.findByRole('heading', { name: 'profile', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('A person profile')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Declaration' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it("keeps the declaration over a failed re-read, said on the screen's line", async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client({
        getState: vi
          .fn()
          .mockResolvedValueOnce(detail())
          .mockRejectedValue(new ApiError('detail down', 502)),
      }),
    });
    expect(await screen.findByRole('heading', { name: 'profile', level: 2 })).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText(/^Could not refresh states: .*detail down/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'profile', level: 2 })).toBeInTheDocument();
  });

  it("says a store gone OFF on a re-read by its own state, never on the screen's line", async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client({
        getState: vi
          .fn()
          .mockResolvedValueOnce(detail())
          .mockRejectedValue(new ApiError('no store', 501)),
      }),
    });
    expect(await screen.findByRole('heading', { name: 'profile', level: 2 })).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it("says a state gone missing on a re-read by its own state, never on the screen's line", async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client({
        getState: vi
          .fn()
          .mockResolvedValueOnce(detail())
          .mockRejectedValue(new ApiError('no such state', 404)),
      }),
    });
    expect(await screen.findByRole('heading', { name: 'profile', level: 2 })).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText("No state named 'profile'")).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it('switching a tab navigates ?tab=', async () => {
    const user = userEvent.setup({ delay: null });
    const { navigate } = renderWithProviders(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      {
        client: client(),
      },
    );
    await user.click(await screen.findByRole('tab', { name: 'Consumers' }));
    expect(navigate).toHaveBeenCalledWith('states', { state: 'profile', tab: 'consumers' });
  });

  it('Delete state confirms, deletes, and clears the selection', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteState = vi.fn().mockResolvedValue({ name: 'profile', deleted: true });
    const { navigate } = renderWithFullAccess(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      {
        client: client({ deleteState }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Delete state' }));
    await clickWhenInteractable(user, await screen.findByRole('button', { name: 'Delete' }));
    expect(deleteState).toHaveBeenCalledWith('profile');
    expect(navigate).toHaveBeenCalledWith('states', {});
  });

  it('holds Cancel while the delete of a state runs', async () => {
    const user = userEvent.setup({ delay: null });
    const held = heldWrite();
    renderWithFullAccess(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      { client: client({ deleteState: held.write }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Delete state' }));
    await expectCancelHeld(user, 'Delete', held);
  });

  it('offers Delete state to a caller granted only its route', async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client(),
      projection: grantedProjection(apiRoutes.delete_api_states_name),
    });
    expect(await screen.findByRole('button', { name: 'Delete state' })).toBeInTheDocument();
  });

  it('draws no Delete state for a caller who may only save the declaration', async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client(),
      projection: grantedProjection(apiRoutes.put_api_states_name),
    });
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete state' })).not.toBeInTheDocument();
  });

  it('a 404 shows the not-found empty state', async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="ghost" tab={undefined} />, {
      client: { getState: vi.fn().mockRejectedValue(new ApiError('missing', 404)) },
    });
    expect(await screen.findByText("No state named 'ghost'")).toBeInTheDocument();
  });

  it('a 501 shows FeatureDisabled', async () => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: { getState: vi.fn().mockRejectedValue(new ApiError('no store', 501)) },
    });
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });
});

describe('StateDetail ownership', () => {
  const ACTS = ['Share state profile', 'Delete state', 'Save'];

  function acts(): string[] {
    return ACTS.filter((name) => screen.queryByRole('button', { name }) !== null);
  }

  it.each([
    ['its owner', fullProjection({ admin: false, routes: ALL_WRITES }), unsharedOwnership, ACTS],
    ['a sharee', fullProjection({ admin: false, routes: ALL_WRITES }), sharedByAnother, []],
    ['an administrator who does not own it', fullProjection(), sharedByAnother, []],
    ['an owner whose role only reads', fullProjection({ admin: false }), unsharedOwnership, []],
  ])('draws %s the acts they may do', async (_who, projection, ownership, drawn) => {
    renderWithProviders(<StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />, {
      client: client({ getState: vi.fn().mockResolvedValue(detail(ownership)) }),
      projection,
    });
    await screen.findByRole('heading', { name: 'profile', level: 2 });
    await settleReads();
    expect(acts()).toEqual(drawn);
  });

  it('badges whom the state is shared with, and that it is disabled', async () => {
    renderWithFullAccess(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      {
        client: client({
          getState: vi.fn().mockResolvedValue(detail({ ...sharedByAnother, enabled: false })),
        }),
      },
    );
    const header = within(await screen.findByRole('banner'));
    expect(header.getByText('Shared with 1')).toBeInTheDocument();
    expect(header.getByText('Disabled')).toBeInTheDocument();
  });

  it('shares the state from its header, says what a share gives, and shows whom it reached', async () => {
    const user = userEvent.setup({ delay: null });
    const shareState = vi.fn().mockResolvedValue({});
    const getState = vi
      .fn()
      .mockResolvedValueOnce(detail())
      .mockResolvedValue(detail({ visibility: 'shared', shared_with: '*' }));
    renderWithFullAccess(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      {
        client: client({
          getState,
          shareState,
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Share state profile' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(
      dialog.getByText(/^Sharing a state lets others read it and read and write its records\./),
    ).toBeInTheDocument();
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareState).toHaveBeenCalledWith('profile', { with: '*' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByText('Shared')).toBeInTheDocument();
  });

  it('unshares the state', async () => {
    const user = userEvent.setup({ delay: null });
    const unshareState = vi.fn().mockResolvedValue({});
    renderWithFullAccess(
      <StateDetail writeEnds={unheldLineEnds} name="profile" tab={undefined} />,
      {
        client: client({
          getState: vi.fn().mockResolvedValue(detail({ visibility: 'shared', shared_with: '*' })),
          unshareState,
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Share state profile' }));
    const dialog = within(await screen.findByRole('dialog'));
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareState).toHaveBeenCalledWith('profile');
    });
  });
});
