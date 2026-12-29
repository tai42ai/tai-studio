/** The Variables page's table, its states, and the acts each caller is offered. */
import { ApiError } from '@tai42/api-client';
import { refocusWindow, settleReads } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import {
  EDITOR,
  listing,
  type ListVariables,
  pickAct,
  renderPage,
  rowOf,
  secretVariable,
  variable,
  VIEWER,
} from './test-utils';

const EMPTY = 'No variables yet. A variable is a value your code tools read by name.';

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('VariablesPage: the table', () => {
  it('heads its columns and reads a plain variable as typed, line breaks kept', async () => {
    renderPage(listing(variable({ value: 'one\n  two' })));
    expect(screen.getByRole('heading', { level: 1, name: 'Variables' })).toBeInTheDocument();
    expect(screen.getByText('Capabilities')).toBeInTheDocument();
    const row = within(await rowOf('REPORT_REGION'));
    for (const name of ['Name', 'Value', 'Owner', 'Visibility', 'Actions']) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
    const value = row.getByText(/one/);
    expect(value.textContent).toBe('one\n  two');
    expect(value).toHaveStyle({ whiteSpace: 'pre-wrap' });
    expect(row.getByText('Private')).toBeInTheDocument();
    expect(row.queryByText('Secret')).toBeNull();
  });

  it('masks a secret beside its badge, and says an emptied one has no value', async () => {
    renderPage(listing(secretVariable(), secretVariable({ name: 'MOVED_KEY', has_value: false })));
    const held = within(await rowOf('API_KEY'));
    expect(held.getByText('••••••')).toBeInTheDocument();
    expect(held.getByText('Secret')).toBeInTheDocument();
    const emptied = within(await rowOf('MOVED_KEY'));
    expect(emptied.getByText('No value')).toHaveClass('tai-status-err');
    expect(emptied.queryByText('••••••')).toBeNull();
  });

  it('names the owner, You on the caller’s own, and badges a shared and a disabled one', async () => {
    renderPage(
      listing(
        variable(),
        variable({
          name: 'TEAM_REGION',
          owner: 'u-bob',
          owner_display_name: 'Bob',
          visibility: 'shared',
          shared_with: ['u-alice'],
          enabled: false,
        }),
      ),
    );
    expect(await within(await rowOf('REPORT_REGION')).findByText('You')).toBeInTheDocument();
    const theirs = within(await rowOf('TEAM_REGION'));
    expect(theirs.getByText('Bob')).toBeInTheDocument();
    expect(theirs.getByText('Shared with 1')).toBeInTheDocument();
    expect(theirs.getByText('Disabled')).toBeInTheDocument();
  });

  it('copies a name', async () => {
    const user = userEvent.setup();
    renderPage(listing(variable()));
    await user.click(within(await rowOf('REPORT_REGION')).getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('REPORT_REGION');
  });
});

describe("VariablesPage: the read's states", () => {
  it('draws skeleton rows while it loads', async () => {
    renderPage(() => new Promise(() => undefined));
    await settleReads();
    expect(screen.getByTestId('variables-loading').children).toHaveLength(3);
  });

  it('says what a variable is where there is none, with its own Add variable…', async () => {
    const user = userEvent.setup();
    renderPage(listing());
    const empty = (await screen.findByText(EMPTY)).closest<HTMLElement>('[role="status"]');
    if (empty === null) throw new Error('no empty state');
    await user.click(await within(empty).findByRole('button', { name: 'Add variable…' }));
    expect(await screen.findByRole('dialog', { name: 'Add variable' })).toBeInTheDocument();
  });

  it("shows the read's error, and reads again on Retry", async () => {
    let failing = true;
    const listVariables: ListVariables = () =>
      failing
        ? Promise.reject(new ApiError('the store is down', 503))
        : Promise.resolve({ items: [variable()] });
    renderPage(listVariables);
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
    expect(screen.queryByText(EMPTY)).toBeNull();
    failing = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    await rowOf('REPORT_REGION');
  });

  it('keeps the rows and says so where a re-read fails', async () => {
    const listVariables = listing(variable());
    renderPage(listVariables);
    await rowOf('REPORT_REGION');
    listVariables.mockRejectedValue(new ApiError('the store is down', 503));
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh variables: the store is down'),
    ).toBeInTheDocument();
    await rowOf('REPORT_REGION');
  });
});

describe('VariablesPage: the acts by role', () => {
  it('offers the owner Edit…, Share… and Delete', async () => {
    const user = userEvent.setup();
    renderPage(listing(variable()));
    await user.click(await screen.findByRole('button', { name: 'Actions for REPORT_REGION' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Edit…',
      'Share…',
      'Delete',
    ]);
  });

  it('offers a sharee no act on it, and the create still', async () => {
    renderPage(listing(variable({ owner: 'u-bob', owner_display_name: 'Bob' })));
    expect(await screen.findByRole('button', { name: 'Add variable…' })).toBeInTheDocument();
    const row = within(await rowOf('REPORT_REGION'));
    expect(row.queryByRole('button', { name: /^Actions/ })).toBeNull();
  });

  it.each([
    ['the table', [variable()], 'REPORT_REGION'],
    ['the empty list', [], EMPTY],
  ])('offers a viewer no act on %s', async (_what, items, shown) => {
    renderPage(listing(...items), { projection: VIEWER });
    await screen.findByText(shown);
    await settleReads();
    expect(screen.queryByRole('button', { name: 'Add variable…' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Actions/ })).toBeNull();
  });

  it('offers each act by its own route', async () => {
    const user = userEvent.setup();
    const projection = {
      ...EDITOR,
      routes: [{ path: '/api/variables/{name}', methods: ['GET', 'PUT'] }],
    };
    renderPage(listing(variable()), { projection });
    await pickAct(user, 'REPORT_REGION', 'Edit…');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Actions for REPORT_REGION' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  });
});
