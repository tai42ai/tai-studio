import {
  type ApiClient,
  ApiError,
  type MediaConversion,
  type MediaConversionDeclare,
} from '@tai42/api-client';
import { heldWrite, pressHeld } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddConversionDialog } from './AddConversionDialog';
import type { ConversionList } from './conversion-pairs';
import { conversionPlacesKey, conversionsKey } from './keys';
import {
  conversion,
  FORMATS,
  ownConversion,
  PDF,
  pickOption,
  renderWithProviders,
  TEXT,
} from './test-utils';

const ONE_INPUT = { url: { type: 'string' }, pages: { type: 'integer' } };
const TWO_INPUTS = { document: { type: 'string' }, query: { type: 'string' } };
const TYPED_NOTE =
  "This session cannot read the tool's inputs. Where the tool has several, type the name of the one that gets the link to the file.";

const schemaOf = (properties: Record<string, unknown>) => ({
  input: { type: 'object', properties },
  output: null,
  description: null,
});

const refusal = (message: string, status: number, field?: string): ApiError =>
  new ApiError(message, status, undefined, undefined, {
    error: message,
    ...(field === undefined ? {} : { field }),
  });

/** A refusal of a field's, whose body names it. */
const refused = (message: string, field: string): ApiError => refusal(message, 400, field);

/** A declared conversion as the server answers it. */
const answered =
  (owner: string | null) =>
  ({ tool, from_format, to_format }: MediaConversionDeclare): Promise<MediaConversion> =>
    Promise.resolve(conversion({ owner, tool, from_format, to_format }));

function renderDialog({
  list = 'everyone',
  conversions = [],
  client = {},
}: {
  readonly list?: ConversionList;
  readonly conversions?: readonly MediaConversion[];
  readonly client?: Partial<ApiClient>;
} = {}) {
  const ends = { announce: vi.fn(), onAdded: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
  const api = {
    listTools: vi.fn(() => Promise.resolve(['acme_ocr', 'document_link_to_text'])),
    getToolSchema: vi.fn(() => Promise.resolve(schemaOf(ONE_INPUT))),
    declareMediaConversion: vi.fn(answered(null)),
    declareMyMediaConversion: vi.fn(answered('u-alice')),
    ...client,
  };
  const { queryClient } = renderWithProviders(
    <AddConversionDialog list={list} formats={FORMATS} conversions={conversions} {...ends} />,
    { client: api },
  );
  return { ...ends, ...api, queryClient, user: userEvent.setup({ pointerEventsCheck: 0 }) };
}

const addButton = () => screen.getByRole('button', { name: 'Add' });
const box = (name: string) => screen.getByRole('combobox', { name });
const typedInput = (name: string) => screen.findByRole('textbox', { name });

async function pickPair(user: UserEvent, from = 'PDF', to = 'Text'): Promise<void> {
  await pickOption(user, 'From', from);
  await pickOption(user, 'To', to);
}

/** Fills the dialog with acme_ocr, PDF and Text, and waits until it can be sent. */
async function fill(user: UserEvent): Promise<void> {
  await pickOption(user, 'Tool', 'acme_ocr');
  await pickPair(user);
  await waitFor(() => {
    expect(addButton()).toBeEnabled();
  });
}

/** The groups of the box `name` with their options, the box closed again. */
async function groupsOf(user: UserEvent, name: string): Promise<(string | null)[][]> {
  await user.click(box(name));
  const groups = within(await screen.findByRole('listbox'))
    .getAllByRole('group')
    .map((group) => [
      document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent ?? null,
      ...within(group)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ]);
  await user.keyboard('{Escape}');
  return groups;
}

describe('AddConversionDialog: the form', () => {
  it.each([
    ['everyone', 'Add conversion for everyone'],
    ['own', 'Add your own conversion'],
  ] as const)('is titled by the list %s', async (list, title) => {
    renderDialog({ list });
    await waitFor(() => {
      expect(box('Tool')).toBeEnabled();
    });
    expect(screen.getByRole('dialog', { name: title })).toHaveAccessibleDescription(
      'The tool gets a link to the file and gives the file back in the new format.',
    );
    expect(addButton()).toBeDisabled();
  });

  it('lists the formats by group and label, Text first in To and the format of From left out', async () => {
    const { user } = renderDialog();
    expect(await groupsOf(user, 'From')).toEqual([
      ['Documents', 'CSV', 'PDF', 'Text', 'Word'],
      ['Images', 'PNG image'],
      ['Audio', 'MP3 audio'],
      ['Video', 'MP4 video'],
    ]);
    await pickOption(user, 'From', 'PNG image');
    expect(await groupsOf(user, 'To')).toEqual([
      ['Documents', 'Text', 'CSV', 'PDF', 'Word'],
      ['Audio', 'MP3 audio'],
      ['Video', 'MP4 video'],
    ]);
  });

  it('empties To when From takes its format', async () => {
    const { user } = renderDialog();
    await fill(user);
    await pickOption(user, 'From', 'Text');
    expect(box('To')).toHaveTextContent('Select…');
    expect(addButton()).toBeDisabled();
  });
});

describe('AddConversionDialog: a save', () => {
  it('adds to the list for everyone, has the lists read again, says it and closes', async () => {
    const { user, queryClient, ...dialog } = renderDialog();
    const lists = [conversionsKey, conversionPlacesKey];
    for (const key of lists) {
      queryClient.setQueryData(key, []);
    }
    await fill(user);
    await user.click(addButton());
    await waitFor(() => {
      expect(dialog.onClose).toHaveBeenCalledOnce();
    });
    expect(dialog.declareMediaConversion).toHaveBeenCalledExactlyOnceWith({
      from_format: PDF,
      to_format: TEXT,
      tool: 'acme_ocr',
      file_argument: null,
      make_default: false,
    });
    expect(dialog.declareMyMediaConversion).not.toHaveBeenCalled();
    for (const key of lists) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(dialog.announce).toHaveBeenCalledExactlyOnceWith('Added: acme_ocr converts PDF to Text');
    expect(dialog.onAdded).toHaveBeenCalledExactlyOnceWith(conversion({ tool: 'acme_ocr' }));
    expect(dialog.onFailed).not.toHaveBeenCalled();
  });

  it("adds to the reader's own list", async () => {
    const { user, ...dialog } = renderDialog({ list: 'own' });
    await fill(user);
    await user.click(addButton());
    await waitFor(() => {
      expect(dialog.onClose).toHaveBeenCalledOnce();
    });
    expect(dialog.declareMyMediaConversion).toHaveBeenCalledOnce();
    expect(dialog.declareMediaConversion).not.toHaveBeenCalled();
  });

  it('is sent once while it runs, and Add says so', async () => {
    const held = heldWrite();
    const { user, onClose } = renderDialog({ client: { declareMediaConversion: held.write } });
    await fill(user);
    await user.click(addButton());
    await pressHeld(await screen.findByRole('button', { name: 'Adding…' }));
    expect(held.write).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    await held.land(conversion({ tool: 'acme_ocr' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
  });
});

describe('AddConversionDialog: the input for the file', () => {
  it('is asked only of a tool with several string inputs, and forgotten with the tool', async () => {
    const { user, declareMediaConversion } = renderDialog({
      client: {
        getToolSchema: (name) =>
          Promise.resolve(schemaOf(name === 'acme_ocr' ? TWO_INPUTS : ONE_INPUT)),
      },
    });
    await pickPair(user);
    await pickOption(user, 'Tool', 'acme_ocr');
    expect(
      await screen.findByRole('combobox', { name: 'Input for the file' }),
    ).toHaveAccessibleDescription("Which of the tool's inputs gets the link to the file.");
    expect(addButton()).toBeDisabled();
    await pickOption(user, 'Input for the file', 'query');
    expect(addButton()).toBeEnabled();

    await pickOption(user, 'Tool', 'document_link_to_text');
    await waitFor(() => {
      expect(addButton()).toBeEnabled();
    });
    expect(screen.queryByRole('combobox', { name: 'Input for the file' })).toBeNull();

    await pickOption(user, 'Tool', 'acme_ocr');
    expect(addButton()).toBeDisabled();
    await pickOption(user, 'Input for the file', 'document');
    await user.click(addButton());
    await waitFor(() => {
      expect(declareMediaConversion).toHaveBeenCalledWith(
        expect.objectContaining({ tool: 'acme_ocr', file_argument: 'document' }),
      );
    });
  });

  it('waits for the schema of the chosen tool, which is read when it is chosen', async () => {
    const held = heldWrite();
    const { user } = renderDialog({ client: { getToolSchema: held.write } });
    await pickPair(user);
    expect(held.write).not.toHaveBeenCalled();
    await pickOption(user, 'Tool', 'acme_ocr');
    expect(held.write).toHaveBeenCalledExactlyOnceWith('acme_ocr', expect.anything());
    expect(screen.queryByText('Input for the file')).toBeNull();
    expect(addButton()).toBeDisabled();
    await held.land(schemaOf(ONE_INPUT));
    expect(addButton()).toBeEnabled();
  });

  it('shows a failed read with Retry in its place, Add disabled until it is read', async () => {
    const getToolSchema = vi
      .fn(() => Promise.resolve(schemaOf(TWO_INPUTS)))
      .mockRejectedValueOnce(new ApiError('schema down', 500));
    const { user } = renderDialog({ client: { getToolSchema } });
    await pickPair(user);
    await pickOption(user, 'Tool', 'acme_ocr');
    const field = await screen.findByRole('group', { name: 'Input for the file' });
    expect(within(field).getByText('schema down')).toBeVisible();
    expect(addButton()).toBeDisabled();
    await user.click(within(field).getByRole('button', { name: 'Retry' }));
    await pickOption(user, 'Input for the file', 'document');
    expect(addButton()).toBeEnabled();
  });

  it('is typed where the schema is refused, and may stay empty', async () => {
    const { user, declareMediaConversion } = renderDialog({
      client: {
        getToolSchema: () => Promise.reject(new ApiError('forbidden', 403)),
        declareMediaConversion: vi
          .fn(answered(null))
          .mockRejectedValueOnce(
            refused('Name which of document, query gets the file.', 'file_argument'),
          ),
      },
    });
    await fill(user);
    const input = await typedInput('Input for the file');
    expect(input).toHaveAccessibleDescription(TYPED_NOTE);
    await user.click(addButton());
    await waitFor(() => {
      expect(input).toHaveAccessibleDescription(
        `${TYPED_NOTE} Name which of document, query gets the file.`,
      );
    });
    expect(declareMediaConversion).toHaveBeenLastCalledWith(
      expect.objectContaining({ file_argument: null }),
    );
    await user.type(input, ' document ');
    await user.click(addButton());
    await waitFor(() => {
      expect(declareMediaConversion).toHaveBeenLastCalledWith(
        expect.objectContaining({ file_argument: 'document' }),
      );
    });
  });
});

describe('AddConversionDialog: the tool', () => {
  it('is typed where the session may not list tools, and one out of reach is refused under it', async () => {
    const { user } = renderDialog({
      client: {
        listTools: () => Promise.reject(new ApiError('forbidden', 403)),
        getToolSchema: () => Promise.reject(new ApiError("Tool 'nope' not registered", 404)),
      },
    });
    await pickPair(user);
    const input = await typedInput('Tool');
    expect(screen.getByText(/^This session cannot list tools/)).toBeVisible();
    await user.type(input, 'nope{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("Tool 'nope' not registered");
    expect(input).toBeInvalid();
    expect(addButton()).toBeDisabled();
  });

  it('is refused by the server where neither the tools nor its schema can be read', async () => {
    const forbidden = () => Promise.reject(new ApiError('forbidden', 403));
    const { user } = renderDialog({
      client: {
        listTools: forbidden,
        getToolSchema: forbidden,
        declareMediaConversion: () => Promise.reject(refusal('unknown tool: nope', 404, 'tool')),
      },
    });
    await pickPair(user);
    await user.type(await typedInput('Tool'), 'nope{Enter}');
    await typedInput('Input for the file');
    await user.click(addButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('unknown tool: nope');
    expect(await typedInput('Tool')).toBeInvalid();
  });

  it('says that there is none', async () => {
    renderDialog({ client: { listTools: () => Promise.resolve([]) } });
    expect(await screen.findByText('No tools are registered on this deployment.')).toBeVisible();
  });
});

describe('AddConversionDialog: the default of the pair', () => {
  it("names the list's default, and makes the new tool it only where the box is ticked", async () => {
    const { user, ...dialog } = renderDialog({ conversions: [conversion()] });
    await fill(user);
    expect(screen.getByText('PDF to Text is done by document_link_to_text today.')).toBeVisible();
    const tick = screen.getByRole('checkbox', { name: 'Use acme_ocr instead' });
    expect(tick).not.toBeChecked();
    await user.click(tick);
    expect(tick).toBeChecked();
    await user.click(addButton());
    await waitFor(() => {
      expect(dialog.onClose).toHaveBeenCalledOnce();
    });
    expect(dialog.declareMediaConversion).toHaveBeenCalledWith(
      expect.objectContaining({ make_default: true }),
    );
    expect(dialog.announce).toHaveBeenCalledExactlyOnceWith(
      'Added: acme_ocr converts PDF to Text. It is now the default.',
    );
  });

  it('forgets the tick with the pair it was set for', async () => {
    const { user } = renderDialog({ conversions: [conversion()] });
    await fill(user);
    await user.click(screen.getByRole('checkbox', { name: 'Use acme_ocr instead' }));
    await pickOption(user, 'From', 'Word');
    expect(screen.queryByRole('checkbox')).toBeNull();
    await pickOption(user, 'From', 'PDF');
    expect(screen.getByRole('checkbox', { name: 'Use acme_ocr instead' })).not.toBeChecked();
  });

  it('says that the default is not running', async () => {
    const { user } = renderDialog({ conversions: [conversion({ loaded: false })] });
    await pickPair(user);
    expect(
      screen.getByText(
        'PDF to Text is set to document_link_to_text, but that tool is not running here.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it("says that one's own tool comes before the one for everyone, with no box", async () => {
    const { user } = renderDialog({ list: 'own', conversions: [conversion()] });
    await fill(user);
    expect(
      screen.getByText(
        'For everyone, PDF to Text is done by document_link_to_text. Your routes, agent templates and presets will use acme_ocr instead.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it("reads the default of the dialog's own list", async () => {
    const { user } = renderDialog({
      list: 'own',
      conversions: [conversion(), ownConversion({ tool: 'alice_ocr' })],
    });
    await fill(user);
    expect(screen.getByText('PDF to Text is done by alice_ocr today.')).toBeVisible();
    expect(screen.queryByText(/^For everyone/)).toBeNull();
  });

  it('says nothing of a default that is only in the other list', async () => {
    const { user } = renderDialog({ conversions: [ownConversion()] });
    await fill(user);
    expect(screen.queryByText(/PDF to Text is/)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('AddConversionDialog: a refusal', () => {
  const NOT_SHARED = 'Share acme_ocr with everyone first: this conversion is for everyone.';

  it.each([
    ['tool', 'Tool', NOT_SHARED],
    ['from_format', 'From', 'PDF is not a format this deployment accepts.'],
    ['to_format', 'To', 'Text is not a format this deployment accepts.'],
  ])('about %s stands under its field, the values kept', async (field, name, message) => {
    const error = refused(message, field);
    const { user, ...dialog } = renderDialog({
      client: { declareMediaConversion: () => Promise.reject(error) },
    });
    await fill(user);
    await user.click(addButton());
    await waitFor(() => {
      expect(box(name)).toHaveAccessibleDescription(message);
    });
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(box('Tool')).toHaveTextContent('acme_ocr');
    expect(box('From')).toHaveTextContent('PDF');
    expect(box('To')).toHaveTextContent('Text');
    expect(dialog.onFailed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'add conversion',
      about: 'add acme_ocr for PDF to Text',
    });
    expect(dialog.onClose).not.toHaveBeenCalled();
    expect(dialog.announce).not.toHaveBeenCalled();
  });

  it('about no field stands above the buttons', async () => {
    const message = 'acme_ocr is already declared for PDF to Text for everyone';
    const { user, onClose } = renderDialog({
      client: { declareMediaConversion: () => Promise.reject(refusal(message, 409)) },
    });
    await fill(user);
    await user.click(addButton());
    expect(await screen.findByText(message)).toBeVisible();
    for (const name of ['Tool', 'From', 'To']) {
      expect(box(name)).toBeValid();
    }
    expect(onClose).not.toHaveBeenCalled();
  });
});
