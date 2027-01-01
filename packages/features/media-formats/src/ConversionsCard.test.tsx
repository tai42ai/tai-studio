/** The two cards of conversions: their rows, who may change them, and what a write leaves. */
import { type ApiClient, ApiError, type MediaConversion } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConversionList } from './conversion-pairs';
import { MediaFormatsPage } from './MediaFormatsPage';
import {
  ADMIN,
  conversion,
  CSV,
  MEMBER,
  ownConversion,
  PDF,
  pickOption,
  renderWithProviders,
  TEXT,
  WORD,
} from './test-utils';

const TITLE = { everyone: 'Conversions for everyone', own: 'Your conversions' } as const;
type SetDefault = ApiClient['setDefaultMediaConversion'];

const PDF_TO_TEXT = { from_format: PDF, to_format: TEXT };

const card = (list: ConversionList): HTMLElement => screen.getByTestId(`conversions-${list}`);
const findTable = (list: ConversionList): Promise<HTMLElement> =>
  screen.findByRole('table', { name: TITLE[list] });
const said = (): HTMLElement => screen.getByTestId('media-formats-announcer');

/** The text of each cell of the list's rows, but the acts'. */
const rowsOf = (list: ConversionList): (string | null)[][] =>
  within(screen.getByRole('table', { name: TITLE[list] }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, 4)
        .map((cell) => cell.textContent),
    );

/** The page over `rows`, read afresh from what `rows` then holds. */
function renderRows(rows: MediaConversion[], client: Partial<ApiClient> = {}, projection = ADMIN) {
  const listConversionPlaces = vi.fn(() => Promise.resolve({ items: [] }));
  renderWithProviders(<MediaFormatsPage search={{}} />, {
    client: {
      listMediaConversions: () => Promise.resolve({ items: [...rows] }),
      listConversionPlaces,
      ...client,
    },
    projection,
  });
  return { listConversionPlaces };
}

/** Makes `tool` the default of its list in `rows`. */
function setDefault(rows: MediaConversion[], owner: string | null, tool: string): MediaConversion {
  rows.splice(
    0,
    rows.length,
    ...rows.map((row) => (row.owner === owner ? { ...row, is_default: row.tool === tool } : row)),
  );
  const made = rows.find((row) => row.owner === owner && row.tool === tool);
  if (made === undefined) throw new Error(`no conversion by ${tool}`);
  return made;
}

/** Takes the row of `tool` out of `rows`. */
function takeOut(rows: MediaConversion[], tool: string): void {
  rows.splice(
    rows.findIndex((row) => row.tool === tool),
    1,
  );
}

const removeName = (tool: string): string => `Remove ${tool} for PDF to Text`;
const removeButton = (list: ConversionList, tool: string): HTMLElement =>
  within(card(list)).getByRole('button', { name: removeName(tool) });

async function openRemove(
  user: UserEvent,
  list: ConversionList,
  tool: string,
): Promise<HTMLElement> {
  const table = await findTable(list);
  await user.click(await within(table).findByRole('button', { name: removeName(tool) }));
  return screen.findByRole('dialog', { name: 'Remove conversion' });
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('the rows', () => {
  it('stand in the card of their list, by from, to and tool, each format by its label', async () => {
    renderRows([
      conversion({ from_format: WORD, tool: 'b_tool' }),
      conversion({ tool: 'z_tool', is_default: false }),
      conversion({ tool: 'a_tool' }),
      conversion({ from_format: PDF, to_format: CSV, tool: 'c_tool' }),
      conversion({ from_format: 'application/x-acme', tool: 'd_tool' }),
      ownConversion(),
    ]);
    const table = await findTable('everyone');
    await within(table).findByRole('button', { name: /^Make default/ });
    expect(rowsOf('everyone')).toEqual([
      ['application/x-acme', 'Text', 'd_tool', ''],
      ['PDF', 'CSV', 'c_tool', ''],
      ['PDF', 'Text', 'a_tool', 'Default'],
      ['PDF', 'Text', 'z_tool', 'Make default'],
      ['Word', 'Text', 'b_tool', ''],
    ]);
    expect(rowsOf('own')).toEqual([['PDF', 'Text', 'acme_ocr', '']]);
    expect(
      within(card('own')).getByText(
        'For the routes, agent templates and presets you own, a conversion here is used instead of the same one for everyone.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('mark a tool that is not loaded, and say of one out of reach that it cannot be run', async () => {
    const user = userEvent.setup();
    const listTools = vi.fn();
    renderRows(
      [
        conversion({ tool: 'gone_tool', loaded: false, in_reach: false }),
        conversion({ from_format: WORD, tool: 'far_tool', in_reach: false }),
        conversion({ from_format: CSV, tool: 'near_tool' }),
      ],
      { listTools },
    );
    const table = await findTable('everyone');
    const row = (tool: string): HTMLElement =>
      within(table).getByRole('row', { name: new RegExp(tool) });
    expect(within(row('gone_tool')).getByRole('button', { name: 'not loaded' })).toBeVisible();
    expect(within(row('gone_tool')).queryByRole('button', { name: 'gone_tool' })).toBeNull();
    expect(within(row('near_tool')).queryByRole('button', { name: 'near_tool' })).toBeNull();
    expect(within(table).getAllByRole('button', { name: 'not loaded' })).toHaveLength(1);

    await user.hover(within(row('far_tool')).getByRole('button', { name: 'far_tool' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('You cannot run this tool');
    expect(listTools).not.toHaveBeenCalled();
  });
});

describe('a reader who is no administrator', () => {
  it('sees the first card with its badge alone, and all three acts on their own', async () => {
    renderRows(
      [
        conversion(),
        conversion({ tool: 'acme_ocr', is_default: false }),
        ownConversion(),
        ownConversion({ tool: 'my_ocr', is_default: false }),
      ],
      {},
      MEMBER,
    );
    await findTable('everyone');
    expect(rowsOf('everyone')).toEqual([
      ['PDF', 'Text', 'acme_ocr', ''],
      ['PDF', 'Text', 'document_link_to_text', 'Default'],
    ]);
    expect(within(card('everyone')).queryByRole('button')).toBeNull();

    const own = within(card('own'));
    expect(own.getByRole('button', { name: 'Add conversion' })).toBeVisible();
    expect(own.getByRole('button', { name: /^Make default/ })).toBeVisible();
    expect(own.getAllByRole('button', { name: /^Remove/ })).toHaveLength(2);
  });

  it('reads on the empty first card that an administrator can add one', async () => {
    renderRows([], {}, MEMBER);
    expect(
      await within(card('everyone')).findByText(
        'No conversions yet. An administrator can add one.',
      ),
    ).toBeVisible();
    expect(within(card('everyone')).queryByRole('button')).toBeNull();
  });
});

it('says of each empty card what to add, with one button', async () => {
  renderRows([]);
  expect(
    await within(card('everyone')).findByText(
      'No conversions yet. Add one so that files can be converted.',
    ),
  ).toBeVisible();
  expect(
    within(card('own')).getByText(
      'No conversions of your own yet. Add one to use a tool you choose.',
    ),
  ).toBeVisible();
  for (const list of ['everyone', 'own'] as const) {
    expect(within(card(list)).getAllByRole('button')).toHaveLength(1);
    expect(within(card(list)).getByRole('button', { name: 'Add conversion' })).toBeVisible();
  }
});

it.each([
  ['everyone', 'Add conversion for everyone'],
  ['own', 'Add your own conversion'],
] as const)('opens the dialog that adds to the list of %s', async (list, name) => {
  const user = userEvent.setup();
  renderRows([], { listTools: () => new Promise(() => undefined) });
  await user.click(await within(card(list)).findByRole('button', { name: 'Add conversion' }));
  expect(await screen.findByRole('dialog', { name })).toBeVisible();
});

describe('Make default', () => {
  it.each<[ConversionList, string | null, (save: SetDefault) => Partial<ApiClient>]>([
    ['everyone', null, (save) => ({ setDefaultMediaConversion: save })],
    ['own', 'u-alice', (save) => ({ setMyDefaultMediaConversion: save })],
  ])(
    'on %s saves at once, moves the badge and no row, and gives the badge the focus',
    async (list, owner, client) => {
      const user = userEvent.setup();
      const rows = [
        conversion({ owner }),
        conversion({ owner, tool: 'acme_ocr', is_default: false }),
      ];
      const save = vi.fn<SetDefault>((_pair, tool) =>
        Promise.resolve(setDefault(rows, owner, tool)),
      );
      const { listConversionPlaces } = renderRows(rows, client(save));
      await findTable(list);
      await waitFor(() => {
        expect(listConversionPlaces).toHaveBeenCalledTimes(1);
      });
      await user.click(
        await within(card(list)).findByRole('button', { name: /^Make default: acme_ocr/ }),
      );

      await waitFor(() => {
        expect(said()).toHaveTextContent('Default for PDF to Text: acme_ocr');
      });
      await waitFor(() => {
        expect(document.activeElement).toHaveTextContent(/^Default$/);
      });
      expect(save).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining(PDF_TO_TEXT),
        'acme_ocr',
      );
      expect(rowsOf(list)).toEqual([
        ['PDF', 'Text', 'acme_ocr', 'Default'],
        ['PDF', 'Text', 'document_link_to_text', 'Make default'],
      ]);
      expect(listConversionPlaces).toHaveBeenCalledTimes(2);
    },
  );

  it('refused, says so in the server’s words under the table and keeps badge and focus', async () => {
    const user = userEvent.setup();
    const words = 'Share summarise_document with everyone first: this conversion is for everyone.';
    renderRows([conversion(), conversion({ tool: 'summarise_document', is_default: false })], {
      setDefaultMediaConversion: () => Promise.reject(new ApiError(words, 400)),
    });
    const table = await findTable('everyone');
    const button = await within(table).findByRole('button', { name: /^Make default/ });
    await user.click(button);

    const refusal = await within(card('everyone')).findByText(words);
    expect(table.compareDocumentPosition(refusal)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(card('own')).queryByRole('alert')).toBeNull();
    expect(rowsOf('everyone')).toEqual([
      ['PDF', 'Text', 'document_link_to_text', 'Default'],
      ['PDF', 'Text', 'summarise_document', 'Make default'],
    ]);
    expect(button).toHaveFocus();
    expect(said().textContent).toBe('');
  });
});

describe('Add conversion', () => {
  const addOf = (list: ConversionList): Promise<HTMLElement> =>
    within(card(list)).findByRole('button', { name: 'Add conversion' });

  it('gives the focus back on Cancel', async () => {
    const user = userEvent.setup();
    renderRows([conversion()]);
    await user.click(await addOf('everyone'));
    const dialog = await screen.findByRole('dialog', { name: 'Add conversion for everyone' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(async () => {
      expect(await addOf('everyone')).toHaveFocus();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('gives the focus to the new row', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const rows = [conversion()];
    renderRows(rows, {
      listTools: () => Promise.resolve(['acme_ocr']),
      getToolSchema: () =>
        Promise.resolve({
          input: { type: 'object', properties: { url: { type: 'string' } } },
          output: null,
          description: null,
        }),
      declareMediaConversion: ({ tool, from_format, to_format }) => {
        const added = conversion({ tool, from_format, to_format, is_default: false });
        rows.push(added);
        return Promise.resolve(added);
      },
    });
    await user.click(await addOf('everyone'));
    const dialog = await screen.findByRole('dialog', { name: 'Add conversion for everyone' });
    await pickOption(user, 'Tool', 'acme_ocr');
    await pickOption(user, 'From', 'PDF');
    await pickOption(user, 'To', 'Text');
    const add = within(dialog).getByRole('button', { name: 'Add' });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await user.click(add);
    await waitFor(() => {
      expect(removeButton('everyone', 'acme_ocr').closest('tr')).toHaveFocus();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Remove', () => {
  const FIRST = conversion({ tool: 'first_tool', declared_at: '2026-12-01T10:00:00Z' });
  const SECOND = conversion({
    tool: 'second_tool',
    declared_at: '2026-12-02T10:00:00Z',
    is_default: false,
  });
  const THIRD = conversion({
    tool: 'a_third_tool',
    declared_at: '2026-12-03T10:00:00Z',
    is_default: false,
  });

  it.each<[string, ConversionList, string, MediaConversion[], string | null]>([
    ['a tool that is not the default', 'everyone', 'second_tool', [FIRST, SECOND], null],
    [
      'the default of a pair with others',
      'everyone',
      'first_tool',
      [THIRD, SECOND, FIRST],
      'second_tool becomes the default.',
    ],
    [
      'the last one for everyone',
      'everyone',
      'first_tool',
      [FIRST],
      'Routes, agent templates and presets set to convert PDF to Text will no longer do it, unless their owner has a conversion of their own.',
    ],
    [
      'the last of one’s own over one for everyone',
      'own',
      'acme_ocr',
      [conversion(), ownConversion()],
      'Your routes, agent templates and presets will use document_link_to_text, as for everyone.',
    ],
    [
      'the last of one’s own with none for everyone',
      'own',
      'acme_ocr',
      [ownConversion()],
      'Your routes, agent templates and presets set to convert PDF to Text will no longer do it.',
    ],
  ])('asks about %s', async (_case, list, tool, rows, consequence) => {
    const user = userEvent.setup();
    renderRows(rows);
    const dialog = await openRemove(user, list, tool);
    const paragraphs = [...dialog.querySelectorAll('p')].map((each) => each.textContent);
    expect(paragraphs).toEqual([
      `Remove ${tool} for PDF to Text?`,
      ...(consequence === null ? [] : [consequence]),
    ]);
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    expect(within(dialog).getByRole('button', { name: 'Remove' })).toBeVisible();
    await user.click(cancel);
    await waitFor(() => {
      expect(removeButton(list, tool)).toHaveFocus();
    });
  });

  it('gives the focus to the next row, then the last one, then Add conversion', async () => {
    const user = userEvent.setup();
    const rows = [FIRST, SECOND, THIRD];
    const removeMediaConversion = vi.fn((_pair: unknown, tool: string) => {
      takeOut(rows, tool);
      return Promise.resolve({ ...PDF_TO_TEXT, tool });
    });
    const { listConversionPlaces } = renderRows(rows, { removeMediaConversion });
    const remove = async (tool: string): Promise<void> => {
      const dialog = await openRemove(user, 'everyone', tool);
      await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };

    // The rows stand as a_third_tool, first_tool, second_tool.
    await remove('first_tool');
    await waitFor(() => {
      expect(removeButton('everyone', 'second_tool')).toHaveFocus();
    });
    expect(removeMediaConversion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(PDF_TO_TEXT),
      'first_tool',
    );
    await waitFor(() => {
      expect(listConversionPlaces).toHaveBeenCalledTimes(2);
    });

    await remove('second_tool');
    await waitFor(() => {
      expect(removeButton('everyone', 'a_third_tool')).toHaveFocus();
    });

    await remove('a_third_tool');
    await waitFor(() => {
      expect(
        within(card('everyone')).getByRole('button', { name: 'Add conversion' }),
      ).toHaveFocus();
    });
  });

  it('on one’s own card removes from the reader’s own list', async () => {
    const user = userEvent.setup();
    const rows = [conversion(), ownConversion()];
    const removeMyMediaConversion = vi.fn((_pair: unknown, tool: string) => {
      takeOut(rows, tool);
      return Promise.resolve({ ...PDF_TO_TEXT, tool });
    });
    renderRows(rows, { removeMyMediaConversion });
    const dialog = await openRemove(user, 'own', 'acme_ocr');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(
      await screen.findByText('No conversions of your own yet. Add one to use a tool you choose.'),
    ).toBeVisible();
    expect(removeMyMediaConversion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(PDF_TO_TEXT),
      'acme_ocr',
    );
    expect(rowsOf('everyone')).toHaveLength(1);
  });

  it('refused, closes the dialog and says so in the server’s words under the table', async () => {
    const user = userEvent.setup();
    renderRows([conversion()], {
      removeMediaConversion: () => Promise.reject(new ApiError('It is not declared.', 404)),
    });
    const dialog = await openRemove(user, 'everyone', 'document_link_to_text');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await within(card('everyone')).findByText('It is not declared.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(removeButton('everyone', 'document_link_to_text')).toHaveFocus();
    });
  });
});
