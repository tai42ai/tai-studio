import { type ApiClient, ApiError, type MediaConversion } from '@tai42/api-client';
import { cancelDialog, completionOwed, heldWrite, refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MediaFormatsPage } from './MediaFormatsPage';
import { conversion, ownConversion, place, renderWithProviders } from './test-utils';

const card = (list: 'everyone' | 'own'): HTMLElement => screen.getByTestId(`conversions-${list}`);

const renderPage = (client: Partial<ApiClient> = {}) =>
  renderWithProviders(<MediaFormatsPage search={{}} />, { client });

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('MediaFormatsPage', () => {
  it('stands under its title, says what it holds, and holds its three cards in order', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Media formats' })).toBeVisible();
    expect(
      screen.getByText(
        'Which tool turns one file format into another, and where files are converted.',
      ),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.getAllByRole('heading', { level: 2 }).map((each) => each.textContent)).toEqual([
        'Conversions for everyone',
        'Your conversions',
        'Where files are converted',
      ]);
    });
  });

  it('shows skeleton rows on both cards of conversions while they are read', async () => {
    renderPage({ listMediaConversions: () => new Promise(() => undefined) });
    expect(await screen.findByTestId('conversions-everyone-loading')).toBeInTheDocument();
    expect(screen.getByTestId('conversions-own-loading')).toBeInTheDocument();
  });

  it.each(['listMediaConversions', 'listMediaFormats'] as const)(
    'shows a first %s that failed on both cards, and reads it again at Retry',
    async (read) => {
      const user = userEvent.setup();
      let down = true;
      renderPage({
        listMediaConversions: () => Promise.resolve({ items: [conversion(), ownConversion()] }),
        ...(read === 'listMediaConversions'
          ? {
              listMediaConversions: () =>
                down
                  ? Promise.reject(new Error('The database is down.'))
                  : Promise.resolve({ items: [conversion(), ownConversion()] }),
            }
          : {
              listMediaFormats: () =>
                down
                  ? Promise.reject(new Error('The database is down.'))
                  : Promise.resolve({ items: [] }),
            }),
      });
      for (const list of ['everyone', 'own'] as const) {
        expect(await within(card(list)).findByRole('alert')).toHaveTextContent(
          'The database is down.',
        );
      }
      down = false;
      await user.click(within(card('own')).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByRole('table', { name: 'Conversions for everyone' })).toBeVisible();
      expect(screen.getByRole('table', { name: 'Your conversions' })).toBeVisible();
    },
  );

  it("says a save of a place's lines that landed with its completion owed, until dismissed", async () => {
    const user = userEvent.setup();
    const text = "preset 'alerts' stands at version 2, but its activation cascades did not all run";
    renderPage({
      listMediaConversions: () => Promise.resolve({ items: [conversion()] }),
      listConversionPlaces: () => Promise.resolve({ items: [place({ kind: 'presets' })] }),
      setPlaceConversions: () => Promise.reject(completionOwed(text)),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit alerts' }));
    await screen.findByRole('button', { name: 'Add line' });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const line = await screen.findByRole('alert');
    expect(line).toHaveTextContent(text);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(within(line).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(text)).toBeNull();
  });

  it("says a refused save of a place's lines under the header once its dialog is gone", async () => {
    const user = userEvent.setup();
    const held = heldWrite();
    renderPage({
      listMediaConversions: () => Promise.resolve({ items: [conversion()] }),
      listConversionPlaces: () => Promise.resolve({ items: [place({ kind: 'presets' })] }),
      setPlaceConversions: held.write,
    });
    await user.click(await screen.findByRole('button', { name: 'Edit alerts' }));
    await screen.findByRole('button', { name: 'Add line' });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await cancelDialog(screen.getByRole('dialog'));
    await held.refuse(new ApiError('The store is down.', 503));
    expect(await screen.findByRole('alert')).toHaveTextContent('The store is down.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the rows and says a re-read that failed once, above the cards', async () => {
    const listMediaConversions = vi
      .fn<() => Promise<{ items: MediaConversion[] }>>()
      .mockResolvedValueOnce({ items: [conversion()] })
      .mockRejectedValue(new Error('The database is down.'));
    renderPage({ listMediaConversions });
    const table = await screen.findByRole('table', { name: 'Conversions for everyone' });
    refocusWindow();
    const line = await screen.findByText('Could not refresh media formats: The database is down.');
    expect(line.compareDocumentPosition(table)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(table).getByText('document_link_to_text')).toBeVisible();
  });
});
