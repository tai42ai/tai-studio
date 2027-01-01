/** The table of publications: each column's words, the row's link, and its menu by grants. */
import type { PublicationEntry } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PublicationsTable } from './PublicationsTable';
import { EDITOR, publicationEntry, renderWithProviders, VIEWER } from './test-utils';

const ADDRESS = 'https://notes.example.com';

function renderTable(publications: readonly PublicationEntry[], projection = EDITOR) {
  const onAct = vi.fn();
  const { navigate } = renderWithProviders(
    <PublicationsTable
      publications={publications}
      kindLabel={(kind) => `kind ${kind}`}
      search={{ kind: 'files' }}
      onAct={onAct}
    />,
    { client: {}, projection },
  );
  return { onAct, navigate };
}

const cellsOf = (name: string): (string | null)[] => {
  const row = screen.getByRole('link', { name: `Open publication ${name}` }).closest('tr');
  if (row === null) throw new Error(`no row holds ${name}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
};

async function openMenu(user: ReturnType<typeof userEvent.setup>): Promise<(string | null)[]> {
  await user.click(await screen.findByRole('button', { name: 'Actions for notes' }));
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

/** Stands in for the browser's clipboard, after `userEvent.setup()` installed its own. */
function stubClipboard(clipboard: Partial<Clipboard> | undefined): void {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
}

afterEach(() => {
  vi.restoreAllMocks();
  globalThis.sessionStorage.clear();
});

describe('PublicationsTable', () => {
  it('says each publication’s kind, address, version, state, owner and visibility', async () => {
    renderTable([
      publicationEntry(),
      publicationEntry({
        name: 'board',
        kind: 'app',
        address: 'https://board.example.com',
        owner: 'u-bob',
        owner_display_name: 'Bob',
        visibility: 'shared',
        shared_with: '*',
        live_version: 3,
        test_version: 4,
        app_state: 'asleep',
      }),
    ]);
    expect(await screen.findByText('You')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Name',
      'Kind',
      'Address',
      'Version',
      'State',
      'Owner',
      'Visibility',
      'Actions',
    ]);
    expect(cellsOf('notes').slice(0, 7)).toEqual([
      'notes',
      'kind files',
      ADDRESS,
      'v2',
      'Serving',
      'You',
      'Private',
    ]);
    expect(cellsOf('board').slice(0, 7)).toEqual([
      'board',
      'kind app',
      'https://board.example.com',
      'v3test v4',
      'Asleep',
      'Bob',
      'Shared',
    ]);
  });

  it('opens the address in a new tab, and the publication from its name or its row', async () => {
    const user = userEvent.setup();
    const { navigate } = renderTable([publicationEntry()]);
    const address = screen.getByRole('link', { name: ADDRESS });
    expect(address).toHaveAttribute('href', ADDRESS);
    expect(address).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Open publication notes' })).toHaveAttribute(
      'href',
      '/publishing?kind=files&publication=notes',
    );
    await user.click(screen.getByText('Serving'));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('publishing', {
      kind: 'files',
      publication: 'notes',
    });
  });

  it('offers the owner every act', async () => {
    const user = userEvent.setup();
    const row = publicationEntry();
    const { onAct } = renderTable([row]);
    await screen.findByText('You');
    expect(await openMenu(user)).toEqual(['Open', 'Copy address', 'Rename…', 'Share…', 'Delete…']);
    await user.click(screen.getByRole('menuitem', { name: 'Rename…' }));
    expect(onAct).toHaveBeenCalledExactlyOnceWith({ act: 'rename', publication: row });
  });

  it.each([
    ['a sharee', EDITOR, 'u-bob', 'Alice'],
    ['an owner who may not write', VIEWER, 'u-alice', 'You'],
  ])('offers %s the address alone', async (_who, projection, owner, said) => {
    const user = userEvent.setup();
    renderTable([publicationEntry({ owner })], projection);
    await screen.findByText(said);
    expect(await openMenu(user)).toEqual(['Open', 'Copy address']);
  });

  it('opens the address from the menu', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(globalThis, 'open').mockReturnValue(null);
    renderTable([publicationEntry()]);
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Open' }));
    expect(open).toHaveBeenCalledExactlyOnceWith(ADDRESS, '_blank', 'noopener,noreferrer');
  });

  it('copies the address and says so beside the menu', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard({ writeText });
    renderTable([publicationEntry()]);
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Copy address' }));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });

  it.each([
    [
      'refuses the copy',
      { writeText: () => Promise.reject(new Error('denied')) },
      'Copy failed: denied. Select the address and copy it.',
    ],
    [
      'throws what is no error',
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      { writeText: () => Promise.reject('denied') },
      'Copy failed: denied. Select the address and copy it.',
    ],
    [
      'has no clipboard',
      undefined,
      'This browser will not write to the clipboard here. Select the address and copy it.',
    ],
  ])('says so where the browser %s', async (_what, clipboard, message) => {
    const user = userEvent.setup();
    stubClipboard(clipboard);
    renderTable([publicationEntry()]);
    await openMenu(user);
    await user.click(screen.getByRole('menuitem', { name: 'Copy address' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
