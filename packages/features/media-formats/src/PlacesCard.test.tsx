/** The card of the places: its rows, its search, its states and whom it offers Edit. */
import { ApiError, type ConversionPlace } from '@tai42/api-client';
import { refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlacesCard } from './PlacesCard';
import { ADMIN, MEMBER, PDF, place, renderWithProviders, TEXT, WORD } from './test-utils';

const EMPTY =
  'Nothing here yet. The routes, agent templates and presets you can see appear here once they can take a file.';
const NOTE =
  'Schedules and hooks are not listed: the agent template or the preset they run converts their files. To convert files for a tool, make a preset of that tool. In its Input schema mark which input is a file, and in its Input map hand the result to the tool. The preset then appears here.';
const PRESET_RESULT = "Its tool gets the result only if the preset's Input map passes it on.";

const PDF_LINE = { from_format: PDF, to_format: TEXT, tool: 'acme_ocr', loaded: true };

afterEach(() => {
  globalThis.sessionStorage.clear();
});

function renderCard(
  places: readonly ConversionPlace[],
  { client = {}, projection = ADMIN }: Parameters<typeof renderWithProviders>[1] = {},
): void {
  renderWithProviders(
    <PlacesCard announce={() => undefined} lineEnds={unheldLineEnds} onOwed={() => undefined} />,
    {
      client: { listConversionPlaces: () => Promise.resolve({ items: [...places] }), ...client },
      projection,
    },
  );
}

async function rowOf(name: string): Promise<HTMLElement> {
  const row = (await screen.findByRole('cell', { name })).closest('tr');
  if (row === null) throw new Error(`no row of ${name}`);
  return row;
}

describe('PlacesCard: the table', () => {
  it('stands under its name and sentence, its table named as the card, the note below', async () => {
    renderCard([place()]);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Where files are converted' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Routes, agent templates and presets can convert the files they get. Each converts only the formats set for it here.',
      ),
    ).toBeVisible();
    const table = await screen.findByRole('table', { name: 'Where files are converted' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map(({ textContent }) => textContent),
    ).toEqual(['Name', 'Kind', 'Owner', 'Converts', 'Actions']);
    expect(screen.getByText(NOTE)).toBeVisible();
  });

  it('lists by kind, then by name', async () => {
    renderCard([
      place({ kind: 'presets', name: 'digest', target: null }),
      place({ kind: 'agents', name: 'assistant', target: null }),
      place({ name: 'status' }),
      place({ name: 'alerts' }),
    ]);
    await rowOf('alerts');
    expect(
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .slice(0, 2)
            .map(({ textContent }) => textContent),
        ),
    ).toEqual([
      ['alerts', 'Route'],
      ['status', 'Route'],
      ['assistant', 'Agent template'],
      ['digest', 'Preset'],
    ]);
  });

  it('shows each pair with its tool, one not loaded marked, one without a conversion said', async () => {
    renderCard([
      place({
        conversions: [
          PDF_LINE,
          { from_format: WORD, to_format: TEXT, tool: 'acme_words', loaded: false },
          { from_format: 'image/x-acme', to_format: TEXT, tool: null, loaded: false },
        ],
      }),
      place({ name: 'status' }),
    ]);
    const row = await rowOf('alerts');
    expect(row).toHaveTextContent('PDF to Text · acme_ocr');
    expect(within(row).getByText('· acme_ocr')).toHaveClass('tai-muted');
    expect(row).toHaveTextContent('Word to Text · acme_words');
    expect(row).toHaveTextContent(
      'image/x-acme to Text · no tool, so these files are not converted',
    );
    expect(within(row).getAllByRole('button', { name: 'not loaded' })).toHaveLength(1);
    expect(within(await rowOf('status')).getByText('none')).toHaveClass('tai-muted');
  });

  it("says under a preset's lines when its tool gets the result, and not where it has none", async () => {
    renderCard([
      place({ kind: 'presets', name: 'digest', target: null, conversions: [PDF_LINE] }),
      place({ kind: 'presets', name: 'recap', target: null }),
    ]);
    expect(within(await rowOf('digest')).getByText(PRESET_RESULT)).toHaveClass('tai-muted');
    expect(within(await rowOf('recap')).queryByText(PRESET_RESULT)).toBeNull();
  });

  it.each([
    ['an administrator', ADMIN],
    ['a member', MEMBER],
  ])(
    'offers %s Edit on an editable row alone, a colleague’s row naming its owner and tool',
    async (_, projection) => {
      renderCard(
        [
          place(),
          place({
            name: 'status',
            owner: 'u-bob',
            owner_display_name: 'Bob',
            editable: false,
            conversions: [{ ...PDF_LINE, tool: 'bobs_reader' }],
          }),
        ],
        { projection },
      );
      const own = within(await rowOf('alerts'));
      expect(await own.findByText('You')).toBeVisible();
      expect(own.getByRole('button', { name: 'Edit alerts' })).toBeVisible();
      const theirs = await rowOf('status');
      expect(within(theirs).getByText('Bob')).toBeVisible();
      expect(theirs).toHaveTextContent('PDF to Text · bobs_reader');
      expect(within(theirs).queryByRole('button')).toBeNull();
    },
  );
});

describe('PlacesCard: the search', () => {
  it('narrows by name, and says where nothing matches with the box still there', async () => {
    const user = userEvent.setup();
    renderCard([place(), place({ name: 'status' })]);
    const box = await screen.findByRole('searchbox', { name: 'Filter by name' });
    await user.type(box, 'STAT');
    await rowOf('status');
    expect(screen.queryByRole('cell', { name: 'alerts' })).toBeNull();
    await user.type(box, 'x');
    expect(screen.getByText('No matches')).toBeVisible();
    expect(
      screen.getByText('No route, agent template or preset matches the search.'),
    ).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(box).toHaveFocus();
  });
});

describe("PlacesCard: the reads' states", () => {
  it('draws skeleton rows while it loads', () => {
    renderCard([], { client: { listConversionPlaces: () => new Promise(() => undefined) } });
    expect(screen.getByTestId('places-loading').children).toHaveLength(3);
  });

  it('says what will stand here where there is nothing yet', async () => {
    renderCard([], { projection: MEMBER });
    expect(await screen.findByText(EMPTY)).toBeVisible();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it.each(['listConversionPlaces', 'listMediaFormats'] as const)(
    'shows the error of a first %s that failed, and reads again on Retry',
    async (read) => {
      const failing = vi.fn(() => Promise.reject(new ApiError('the store is down', 503)));
      renderCard([place()], { client: { [read]: failing } });
      expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
      expect(failing).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps the rows and says so where a re-read fails', async () => {
    const listConversionPlaces = vi.fn(() => Promise.resolve({ items: [place()] }));
    renderCard([], { client: { listConversionPlaces } });
    await rowOf('alerts');
    listConversionPlaces.mockRejectedValue(new ApiError('the store is down', 503));
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh media formats: the store is down'),
    ).toBeVisible();
    await rowOf('alerts');
  });
});
