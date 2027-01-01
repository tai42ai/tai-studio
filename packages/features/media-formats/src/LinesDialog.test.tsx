/** The dialog that sets a place's lines, opened from the place's row. */
import {
  type ApiClient,
  ApiError,
  type ConversionPlace,
  type ConversionPlaceLine,
  type MediaConversion,
} from '@tai42/api-client';
import type { OwedEnd } from '@tai42/studio-sdk';
import { cancelDialog, completionOwed, heldWrite, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlacesCard } from './PlacesCard';
import {
  conversion,
  CSV,
  ownConversion,
  PDF,
  pickOption,
  place,
  PNG,
  renderWithProviders,
  TEXT,
  WORD,
} from './test-utils';

const HALF_FILLED = 'Choose both formats, or remove the line.';
const NONE_READY = 'No conversion is ready to use. Add one on this page first.';

/** PDF leads to Text and to Word, CSV to Text alone. */
const CONVERSIONS = [
  conversion(),
  conversion({ to_format: WORD, tool: 'acme_words' }),
  conversion({ from_format: CSV, tool: 'acme_tables' }),
];
const PDF_LINE: ConversionPlaceLine = {
  from_format: PDF,
  to_format: TEXT,
  tool: 'document_link_to_text',
  loaded: true,
};
const CSV_LINE: ConversionPlaceLine = {
  from_format: CSV,
  to_format: TEXT,
  tool: 'acme_tables',
  loaded: true,
};
/** A line whose pair no list has any more. */
const LOST_LINE: ConversionPlaceLine = {
  from_format: PNG,
  to_format: TEXT,
  tool: null,
  loaded: false,
};

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.sessionStorage.clear();
});

interface Opened {
  readonly user: UserEvent;
  readonly announce: ReturnType<typeof vi.fn<(message: string) => void>>;
  readonly failed: ReturnType<typeof vi.fn<(line: unknown) => void>>;
  readonly owed: ReturnType<typeof vi.fn<OwedEnd>>;
}

async function openLines(
  edited: ConversionPlace,
  {
    conversions = CONVERSIONS,
    client = {},
  }: {
    readonly conversions?: readonly MediaConversion[];
    readonly client?: Partial<ApiClient>;
  } = {},
): Promise<Opened> {
  const user = userEvent.setup();
  const announce = vi.fn<(message: string) => void>();
  const failed = vi.fn<(line: unknown) => void>();
  const owed = vi.fn<OwedEnd>();
  renderWithProviders(
    <PlacesCard announce={announce} lineEnds={{ ...unheldLineEnds, failed }} onOwed={owed} />,
    {
      client: {
        listMediaConversions: () => Promise.resolve({ items: [...conversions] }),
        listConversionPlaces: () => Promise.resolve({ items: [edited] }),
        ...client,
      },
    },
  );
  await user.click(await screen.findByRole('button', { name: `Edit ${edited.name}` }));
  await screen.findByRole('dialog', { name: `Conversions of ${edited.name}` });
  return { user, announce, failed, owed };
}

const box = (name: string): HTMLElement => screen.getByRole('combobox', { name });
const saveButton = (): HTMLElement => screen.getByRole('button', { name: 'Save' });
const addLine = (user: UserEvent): Promise<void> =>
  user.click(screen.getByRole('button', { name: 'Add line' }));
const optionNames = (): (string | null)[] =>
  screen.getAllByRole('option').map(({ textContent }) => textContent);

describe('LinesDialog: the lines', () => {
  it('names the place, says what a save does to it and shows its lines', async () => {
    await openLines(place({ conversions: [PDF_LINE] }));
    expect(
      screen.getByText('Choose the formats alerts converts. The original file is always kept.'),
    ).toBeVisible();
    expect(
      screen.getByText(
        "The tool gets the result only if the route's Start expression passes it on.",
      ),
    ).toBeVisible();
    expect(await screen.findByRole('group', { name: 'Line 1' })).toBeVisible();
    await waitFor(() => {
      expect(box('Line 1, from')).toHaveTextContent('PDF');
    });
    expect(box('Line 1, to')).toHaveTextContent('Text');
  });

  it('gives a new line’s From the focus, fills the one To it leads to, and lets it be opened', async () => {
    const { user } = await openLines(place());
    await addLine(user);
    expect(box('Line 1, from')).toHaveFocus();
    expect(box('Line 1, to')).toBeDisabled();
    await pickOption(user, 'Line 1, from', 'CSV');
    await waitFor(() => {
      expect(box('Line 1, to')).toHaveTextContent('Text');
    });
    await user.click(box('Line 1, to'));
    expect(optionNames()).toEqual(['Text']);
  });

  it('offers in From what a pair starts from, a format another line holds disabled', async () => {
    const { user } = await openLines(place({ conversions: [CSV_LINE] }));
    await addLine(user);
    await user.click(box('Line 2, from'));
    expect(optionNames()).toEqual(['CSV', 'PDF']);
    expect(screen.getByRole('option', { name: 'CSV' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('option', { name: 'PDF' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('offers in To what the From leads to, Text first', async () => {
    const { user } = await openLines(place());
    await addLine(user);
    await pickOption(user, 'Line 1, from', 'PDF');
    await user.click(box('Line 1, to'));
    expect(optionNames()).toEqual(['Text', 'Word']);
  });

  it('offers a pair of either list, and none whose default that counts is not loaded', async () => {
    const { user } = await openLines(place(), {
      conversions: [
        conversion(),
        ownConversion({ loaded: false }),
        ownConversion({ from_format: CSV }),
        conversion({ from_format: WORD }),
      ],
    });
    await addLine(user);
    await user.click(box('Line 1, from'));
    expect(optionNames()).toEqual(['CSV', 'Word']);
  });

  it('puts the focus after a removal on the next From, or on Add line', async () => {
    const { user } = await openLines(place({ conversions: [PDF_LINE, CSV_LINE] }));
    await user.click(await screen.findByRole('button', { name: 'Remove line 1' }));
    expect(box('Line 1, from')).toHaveFocus();
    expect(box('Line 1, from')).toHaveTextContent('CSV');
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }));
    expect(screen.getByRole('button', { name: 'Add line' })).toHaveFocus();
  });

  it('names the columns once above the rows, and on each box on a phone', async () => {
    const phone = { matches: false };
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: phone.matches,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const lines = { conversions: [PDF_LINE, CSV_LINE] };
    const { user } = await openLines(place(lines));
    await screen.findByRole('group', { name: 'Line 2' });
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getAllByText('From')).toHaveLength(1);
    phone.matches = true;
    await user.click(screen.getByRole('button', { name: 'Remove line 2' }));
    await addLine(user);
    expect(dialog.getAllByText('From')).toHaveLength(2);
    expect(dialog.getAllByText('To')).toHaveLength(2);
  });
});

describe('LinesDialog: the pairs it can offer', () => {
  it('says where none is ready, with no Save', async () => {
    await openLines(place(), { conversions: [conversion({ loaded: false })] });
    expect(await screen.findByText(NONE_READY)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Add line' })).toBeNull();
    expect(saveButton()).toBeDisabled();
  });

  it('shows the lines a place still holds instead, so that they can be removed', async () => {
    const setPlaceConversions = vi.fn(() => Promise.resolve(place()));
    const { user, announce } = await openLines(place({ conversions: [LOST_LINE] }), {
      conversions: [],
      client: { setPlaceConversions },
    });
    await user.click(await screen.findByRole('button', { name: 'Remove line 1' }));
    expect(screen.queryByText(NONE_READY)).toBeNull();
    await user.click(saveButton());
    await waitFor(() => {
      expect(announce).toHaveBeenCalledWith('alerts now converts nothing');
    });
    expect(setPlaceConversions).toHaveBeenCalledWith('routes', 'alerts', { conversions: [] });
  });

  it('waits for the conversions with no Save', async () => {
    await openLines(place(), {
      client: { listMediaConversions: () => new Promise(() => undefined) },
    });
    expect(screen.getByTestId('lines-loading')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('shows a failed read of the conversions, and reads again on Retry', async () => {
    const listMediaConversions = vi
      .fn(() => Promise.resolve({ items: [...CONVERSIONS] }))
      .mockRejectedValueOnce(new ApiError('the store is down', 503));
    const { user } = await openLines(place(), { client: { listMediaConversions } });
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
    expect(saveButton()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Add line' })).toBeVisible();
    expect(saveButton()).toBeEnabled();
  });
});

describe('LinesDialog: the save', () => {
  it.each(['routes', 'agents', 'presets'])(
    'sends the kind %s, the name and the lines alone, shows the new lines and says so',
    async (kind) => {
      const edited = place({ kind, conversions: [LOST_LINE] });
      const setPlaceConversions = vi.fn(() => Promise.resolve(edited));
      const listConversionPlaces = vi
        .fn(() => Promise.resolve({ items: [{ ...edited, conversions: [LOST_LINE, CSV_LINE] }] }))
        .mockResolvedValueOnce({ items: [edited] });
      const { user, announce } = await openLines(edited, {
        client: { setPlaceConversions, listConversionPlaces },
      });
      await screen.findByRole('group', { name: 'Line 1' });
      await addLine(user);
      await pickOption(user, 'Line 2, from', 'CSV');
      await user.click(saveButton());
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(setPlaceConversions).toHaveBeenCalledExactlyOnceWith(kind, 'alerts', {
        conversions: [
          { from_format: PNG, to_format: TEXT },
          { from_format: CSV, to_format: TEXT },
        ],
      });
      expect(screen.getByRole('table')).toHaveTextContent('CSV to Text · acme_tables');
      expect(announce).toHaveBeenCalledExactlyOnceWith(
        'alerts now converts PNG image to Text, CSV to Text',
      );
      expect(screen.getByRole('button', { name: 'Edit alerts' })).toHaveFocus();
    },
  );

  it('sends nothing with a line half filled, and says so under it until it is filled', async () => {
    const setPlaceConversions = vi.fn(() => Promise.resolve(place()));
    const { user } = await openLines(place({ conversions: [CSV_LINE] }), {
      client: { setPlaceConversions },
    });
    await screen.findByRole('group', { name: 'Line 1' });
    await addLine(user);
    expect(screen.queryByText(HALF_FILLED)).toBeNull();

    await user.click(saveButton());
    const words = await screen.findByText(HALF_FILLED);
    expect(screen.getByRole('group', { name: 'Line 2' })).toHaveAccessibleDescription(HALF_FILLED);
    expect(words).toBeVisible();
    expect(box('Line 2, from')).toHaveFocus();

    await pickOption(user, 'Line 2, from', 'PDF');
    expect(screen.getByText(HALF_FILLED)).toBeVisible();
    await user.click(saveButton());
    await waitFor(() => {
      expect(box('Line 2, to')).toHaveFocus();
    });

    await pickOption(user, 'Line 2, to', 'Word');
    await waitFor(() => {
      expect(screen.queryByText(HALF_FILLED)).toBeNull();
    });
    expect(setPlaceConversions).not.toHaveBeenCalled();
  });

  it('closes on a save that landed with its completion owed, shows the new lines and hands the page the text', async () => {
    const text = "preset 'alerts' stands at version 2, but its activation cascades did not all run";
    const edited = place({ kind: 'presets', conversions: [PDF_LINE, CSV_LINE] });
    const listConversionPlaces = vi
      .fn(() => Promise.resolve({ items: [{ ...edited, conversions: [CSV_LINE] }] }))
      .mockResolvedValueOnce({ items: [edited] });
    const { user, announce, failed, owed } = await openLines(edited, {
      client: {
        setPlaceConversions: () => Promise.reject(completionOwed(text)),
        listConversionPlaces,
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Remove line 1' }));
    await user.click(saveButton());
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('table')).not.toHaveTextContent('PDF to Text');
    });
    expect(screen.getByRole('table')).toHaveTextContent('CSV to Text · acme_tables');
    expect(owed).toHaveBeenCalledExactlyOnceWith(text, expect.any(Promise));
    expect(failed).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('keeps the dialog with a refusal in the server’s words', async () => {
    const held = heldWrite();
    const { user, announce, failed } = await openLines(place({ conversions: [PDF_LINE] }), {
      client: { setPlaceConversions: held.write },
    });
    await screen.findByRole('group', { name: 'Line 1' });
    await user.click(saveButton());
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeVisible();
    await held.refuse(new ApiError('alerts is not yours or does not exist', 404));
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
      'alerts is not yours or does not exist',
    );
    expect(announce).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it('hands the page a refusal that lands once the dialog is gone', async () => {
    const held = heldWrite();
    const { user, failed } = await openLines(place({ conversions: [PDF_LINE] }), {
      client: { setPlaceConversions: held.write },
    });
    await screen.findByRole('group', { name: 'Line 1' });
    await user.click(saveButton());
    await cancelDialog(screen.getByRole('dialog'));
    const error = new ApiError('the store is down', 503);
    await held.refuse(error);
    expect(failed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'save conversions',
      about: 'save the conversions of alerts',
    });
  });
});
