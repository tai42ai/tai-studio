import type { ApiClient, TeamThing, TeamThingPage } from '@tai42/api-client';
import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { useApi } from '../hooks/useApi';
import { teamThingsQuery } from '../shared-reads';
import { deferred } from '../testing';
import type { TeamThingsSubject } from './team-things';
import { TeamThingsDialog, type TeamThingsViewRead } from './team-things-dialog';
import {
  completionOwed,
  directoryRead,
  memberRow,
  renderAsAdmin,
  UNLANDED,
} from './test-principal-harness';

/** A rejection the API client would throw for `status`. */
function refusal(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

const PRIVATE: TeamThing = { kind: 'presets', name: 'digest', owner: 'p-1', enabled: true };
const DISABLED: TeamThing = { kind: 'schedules', name: 'nightly', owner: 'p-1', enabled: false };
const OWN: TeamThing = { kind: 'hooks', name: 'on-alert', owner: 'p-admin', enabled: false };

const SUBJECT: TeamThingsSubject = {
  name: 'alice@example.com',
  owners: ['p-1'],
  isOwn: false,
  told: 'owner',
};

/** A settled view read over `pages`. */
function viewRead(
  pages: readonly TeamThingPage[],
  overrides: Partial<TeamThingsViewRead> = {},
): TeamThingsViewRead {
  return {
    data: { pages },
    isError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

function renderDialog(
  overrides: Partial<ApiClient> = {},
  view: TeamThingsViewRead = viewRead([{ items: [PRIVATE, DISABLED], next: null }]),
  subject: TeamThingsSubject = SUBJECT,
) {
  const client = {
    transferTeamThing: vi.fn().mockResolvedValue({}),
    disableTeamThing: vi.fn().mockResolvedValue(PRIVATE),
    enableTeamThing: vi.fn().mockResolvedValue(DISABLED),
    ...overrides,
  };
  const onFailed = vi.fn();
  renderAsAdmin(
    <TeamThingsDialog
      subject={subject}
      view={view}
      directory={directoryRead([memberRow('m-0', 'admin@example.com', ['p-admin'])])}
      onFailed={onFailed}
      onClose={vi.fn()}
    />,
    client,
  );
  return { client, view, onFailed };
}

async function openRowAct(rowName: string, item: string): Promise<void> {
  const user = userEvent.setup();
  const row = (await screen.findAllByTestId('team-thing-row')).find((r) =>
    within(r).queryByText(rowName),
  );
  if (row === undefined) throw new Error(`no row ${rowName}`);
  await user.click(within(row).getByRole('button', { name: `Actions for ${rowName}` }));
  await user.click(screen.getByRole('menuitem', { name: item }));
}

describe('TeamThingsDialog', () => {
  it("keeps the rows over a failed re-read, said on the dialog's line", async () => {
    const view = viewRead([{ items: [PRIVATE], next: null }], {
      isRefetchError: true,
      error: new Error('view down'),
    });
    renderDialog({}, view);
    const dialog = await screen.findByRole('dialog', { name: 'Team things of alice@example.com' });
    expect(
      within(dialog).getByText('Could not refresh team things of alice@example.com: view down'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('digest')).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(view.refetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the rows when Show more fails, its error and Retry under them', async () => {
    const view = viewRead([{ items: [PRIVATE], next: { kind: 'presets', name: 'digest' } }], {
      hasNextPage: true,
      isFetchNextPageError: true,
      error: new Error('page down'),
    });
    renderDialog({}, view);
    expect(await screen.findByText('page down')).toBeInTheDocument();
    expect(screen.getByText('digest')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(view.fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("lists the view's rows over the person's principals with their state", async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Team things of alice@example.com' });
    expect(dialog).toHaveAccessibleDescription(
      'Private things and disabled things of alice@example.com. A shared thing that is enabled is not listed.',
    );
    expect(await within(dialog).findByText('digest')).toBeInTheDocument();
    expect(within(dialog).getByText('Disabled')).toBeInTheDocument();
  });

  it('shows the empty text', async () => {
    renderDialog({}, viewRead([{ items: [], next: null }]));
    expect(
      await screen.findByText('alice@example.com has no private or disabled things.'),
    ).toBeInTheDocument();
  });

  it('reads the next page with Show more while the server answers a next', async () => {
    const view = viewRead([{ items: [PRIVATE], next: { kind: 'presets', name: 'digest' } }], {
      hasNextPage: true,
    });
    renderDialog({}, view);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Show more' }));
    expect(view.fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('offers no Show more once the server answers no next', async () => {
    renderDialog();
    await screen.findByText('digest');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it("shows the opening read's failure with Retry", async () => {
    const view = viewRead([], {
      data: undefined,
      isError: true,
      error: new Error('view down'),
    });
    renderDialog({}, view);
    expect(await screen.findByText('view down')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(view.refetch).toHaveBeenCalledTimes(1);
  });

  it('disables a row after asking once, then reads the page again', async () => {
    const { client, view } = renderDialog();
    await openRowAct('digest', 'Disable');
    const confirm = screen.getByRole('dialog', { name: 'Disable digest' });
    expect(
      within(confirm).getByText(
        'digest can no longer be used, run or fired. Its owner keeps reading it.',
      ),
    ).toBeInTheDocument();
    await userEvent.setup().click(within(confirm).getByRole('button', { name: 'Disable' }));
    await waitFor(() => {
      expect(client.disableTeamThing).toHaveBeenCalledWith('presets', 'digest');
    });
    await waitFor(() => {
      expect(view.refetch).toHaveBeenCalledTimes(1);
    });
  });

  it('transfers to the picked person, the caller preselected and marked', async () => {
    const { client } = renderDialog();
    await openRowAct('nightly', 'Transfer…');
    const confirm = screen.getByRole('dialog', { name: 'Transfer nightly' });
    expect(
      within(confirm).getByText(
        'The thing keeps its sharing and its key; it fires again when its new owner sets a key of their own. Its owner is told.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(confirm).getByRole('combobox', { name: 'New owner' })).toHaveTextContent(
        'admin@example.com (you)',
      );
    });
    await userEvent.setup().click(within(confirm).getByRole('button', { name: 'Transfer' }));
    await waitFor(() => {
      expect(client.transferTeamThing).toHaveBeenCalledWith('schedules', 'nightly', {
        to: 'p-admin',
      });
    });
  });

  it("shows the server's text under the table when an act is refused, the rows read again", async () => {
    const text = 'the notification could not be written';
    const { view } = renderDialog({
      enableTeamThing: vi.fn().mockRejectedValue(refusal(text, 503)),
    });
    await openRowAct('nightly', 'Enable');
    await userEvent.setup().click(
      within(screen.getByRole('dialog', { name: 'Enable nightly' })).getByRole('button', {
        name: 'Enable',
      }),
    );
    expect(
      await screen.findByText(`Could not enable nightly (schedules): ${text}`),
    ).toBeInTheDocument();
    expect(view.refetch).toHaveBeenCalledTimes(1);
  });

  it("offers the caller's own disabled row Enable alone", async () => {
    renderDialog({}, viewRead([{ items: [OWN], next: null }]), {
      name: 'admin@example.com',
      owners: ['p-admin'],
      isOwn: true,
      told: 'owner',
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for on-alert' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Enable']);
  });

  it("ends a service principal's Transfer line with the administrators told", async () => {
    renderDialog({}, undefined, {
      name: 'Robot',
      owners: ['p-1'],
      isOwn: false,
      told: 'administrators',
    });
    await openRowAct('nightly', 'Transfer…');
    expect(
      within(screen.getByRole('dialog', { name: 'Transfer nightly' })).getByText(
        /The administrators are told\.$/,
      ),
    ).toBeInTheDocument();
  });

  it('leaves the act opened since where a cancelled one lands', async () => {
    const user = userEvent.setup();
    let land = (): void => undefined;
    const disableTeamThing = vi.fn(
      () =>
        new Promise<TeamThing>((resolve) => {
          land = () => {
            resolve(PRIVATE);
          };
        }),
    );
    const { view } = renderDialog({ disableTeamThing });
    await openRowAct('digest', 'Disable');
    const first = screen.getByRole('dialog', { name: 'Disable digest' });
    await user.click(within(first).getByRole('button', { name: 'Disable' }));
    await user.click(within(first).getByRole('button', { name: 'Cancel' }));
    await openRowAct('nightly', 'Enable');

    land();
    await waitFor(() => {
      expect(view.refetch).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('dialog', { name: 'Enable nightly' })).toBeInTheDocument();
  });

  it.each([
    ['Transfer…', 'Transfer', 'transferTeamThing', 'transfer nightly (schedules)'],
    ['Enable', 'Enable', 'enableTeamThing', 'enable nightly (schedules)'],
  ])('tells its host a refused %s, shown under the table', async (item, confirm, door, about) => {
    const refused = refusal('the thing is held', 409);
    const { onFailed } = renderDialog({ [door]: vi.fn().mockRejectedValue(refused) });
    await openRowAct('nightly', item);
    const press = screen.getByRole('button', { name: confirm });
    await waitFor(() => {
      expect(press).toBeEnabled();
    });
    await userEvent.setup().click(press);
    expect(await screen.findByText(`Could not ${about}: the thing is held`)).toBeInTheDocument();
    expect(onFailed.mock.calls).toEqual([[{ error: refused, scope: 'Team things', about }]]);
  });

  it('tells its host the refusal of a cancelled act', async () => {
    const user = userEvent.setup();
    const late = deferred<never>();
    const refused = refusal('the thing is held', 409);
    const { onFailed } = renderDialog({ disableTeamThing: vi.fn(() => late.promise) });
    await openRowAct('digest', 'Disable');
    const confirm = screen.getByRole('dialog', { name: 'Disable digest' });
    await user.click(within(confirm).getByRole('button', { name: 'Disable' }));
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await act(async () => {
      late.reject(refused);
      await Promise.resolve();
    });
    expect(onFailed.mock.calls).toEqual([
      [{ error: refused, scope: 'Team things', about: 'disable digest (presets)' }],
    ]);
  });

  it('tells its host no refusal of a transfer that landed with its notice owed', async () => {
    const text = "digest is Ada's now; its former owner is not yet told";
    const { onFailed } = renderDialog({
      transferTeamThing: vi.fn().mockRejectedValue(completionOwed(text)),
    });
    await openRowAct('digest', 'Transfer…');
    const press = screen.getByRole('button', { name: 'Transfer' });
    await waitFor(() => {
      expect(press).toBeEnabled();
    });
    await userEvent.setup().click(press);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onFailed).not.toHaveBeenCalled();
    expect(screen.queryByText('Something went wrong')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(text)).toBeNull();
  });

  it.each([
    [
      'lands',
      (read: { resolve: (value: undefined) => void }) => {
        read.resolve(undefined);
      },
    ],
    [
      'fails',
      (read: { reject: (reason: unknown) => void }) => {
        read.reject(new Error('view down'));
      },
    ],
  ])(
    'says what a transfer still owes once the re-read %s, its confirm closed before',
    async (_end, settle) => {
      const text = "digest is Ada's now; its former owner is not yet told";
      const reread = deferred<undefined>();
      renderDialog(
        { transferTeamThing: vi.fn().mockRejectedValue(completionOwed(text)) },
        viewRead([{ items: [PRIVATE, DISABLED], next: null }], { refetch: () => reread.promise }),
      );
      await openRowAct('digest', 'Transfer…');
      const press = screen.getByRole('button', { name: 'Transfer' });
      await waitFor(() => {
        expect(press).toBeEnabled();
      });
      await userEvent.setup().click(press);
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Transfer' })).toBeNull();
      });
      expect(screen.queryByText(text)).toBeNull();
      await act(async () => {
        settle(reread);
        await Promise.resolve();
      });
      expect(screen.getByText(text)).toBeInTheDocument();
    },
  );

  it('says what the second of two transfers still owes, sent before the re-read of the first has ended', async () => {
    const first = "digest is Ada's now; its former owner is not yet told";
    const second = "nightly is Ada's now; its former owner is not yet told";
    const page: TeamThingPage = { items: [PRIVATE, DISABLED], next: null };
    const reread = deferred<undefined>();
    const listTeamThings = vi
      .fn()
      .mockResolvedValueOnce(page)
      .mockImplementation(() => reread.promise.then(() => page));
    const transferTeamThing = vi
      .fn()
      .mockRejectedValueOnce(completionOwed(first))
      .mockRejectedValueOnce(completionOwed(second));
    function Host() {
      const view = useInfiniteQuery(teamThingsQuery(useApi(), SUBJECT.owners));
      return (
        <TeamThingsDialog
          subject={SUBJECT}
          view={view}
          directory={directoryRead([memberRow('m-0', 'admin@example.com', ['p-admin'])])}
          onFailed={vi.fn()}
          onClose={vi.fn()}
        />
      );
    }
    renderAsAdmin(
      <QueryClientProvider client={new QueryClient()}>
        <Host />
      </QueryClientProvider>,
      { listTeamThings, transferTeamThing },
    );
    for (const name of ['digest', 'nightly']) {
      await openRowAct(name, 'Transfer…');
      const press = screen.getByRole('button', { name: 'Transfer' });
      await waitFor(() => {
        expect(press).toBeEnabled();
      });
      await userEvent.setup().click(press);
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Transfer' })).toBeNull();
      });
    }
    expect(transferTeamThing).toHaveBeenCalledTimes(2);
    await act(async () => {
      reread.resolve(undefined);
      await reread.promise;
    });

    expect(await screen.findByText(second)).toBeInTheDocument();
    expect(screen.queryByText(first)).toBeNull();
  });

  it("holds each act's in-flight state in its own confirm, and names the record of a refusal", async () => {
    const user = userEvent.setup();
    const late = deferred<never>();
    renderDialog({ disableTeamThing: vi.fn(() => late.promise) });
    await openRowAct('digest', 'Disable');
    const first = screen.getByRole('dialog', { name: 'Disable digest' });
    await user.click(within(first).getByRole('button', { name: 'Disable' }));
    await user.click(within(first).getByRole('button', { name: 'Cancel' }));
    await openRowAct('nightly', 'Enable');
    const second = screen.getByRole('dialog', { name: 'Enable nightly' });
    expect(within(second).getByRole('button', { name: 'Enable' })).toBeEnabled();
    expect(within(second).queryByRole('button', { name: /Enabling/ })).toBeNull();

    await act(async () => {
      late.reject(refusal('the thing is held', 409));
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog', { name: 'Enable nightly' })).toBeInTheDocument();
    expect(screen.getByText('Could not disable digest (presets): the thing is held')).toBeVisible();
  });

  it.each(UNLANDED)('reads a transfer answered %s as a refusal', async (_what, answer) => {
    const { onFailed } = renderDialog({ transferTeamThing: vi.fn().mockRejectedValue(answer) });
    await openRowAct('nightly', 'Transfer…');
    const press = screen.getByRole('button', { name: 'Transfer' });
    await waitFor(() => {
      expect(press).toBeEnabled();
    });
    await userEvent.setup().click(press);
    expect(
      await screen.findByText(`Could not transfer nightly (schedules): ${answer.message}`),
    ).toBeInTheDocument();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });
});
