/**
 * The Edit declarations dialog: it saves the attachment's declaration values; when the save
 * would leave open records uncovered it lists them from the refusal's payload, takes the
 * template's close input and retries with it.
 */
import { ApiError, type StateAttachment, type StateTemplateListItem } from '@tai42/api-client';
import { pressHeld } from '@tai42/test-support';
import { useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ComponentProps, ReactNode } from 'react';
import { describe, expect, it, type Mock, onTestFinished, vi } from 'vitest';

import { EditDeclarationsDialog } from './EditDeclarationsDialog';
import { clickWhenInteractable, renderWithFullAccess, type StubApiClient } from './test-utils';

const HEADING = 'Open records the new declarations no longer cover';
const NO_INPUT_LINE = "Saving closes these records with the template's close program.";
const INPUT_LINE = "Saving closes these records with the template's close program. It takes:";
const REFUSAL_MESSAGE =
  "updating the declarations of template 'notes' on state 'profile' would orphan 1 open record. Repeat the update with options.close";
const CLOSE_INPUT_MESSAGE =
  "updating the declarations of template 'notes' on state 'profile': the close input is invalid under the template's reconcile input schema: reason is too short";

const NOT_AN_OBJECT_MESSAGE =
  'The close input must be an object. Fill it in to close these records.';

const FIRST = { subject: 't-001', kind: 'thread', id: 'n1', label: 'First open note' };
const SECOND = { subject: 't-002', kind: 'thread', id: 'n2', label: 'Second open note' };

const REASON_SCHEMA = {
  type: 'object',
  properties: { reason: { type: 'string', title: 'Reason' } },
  required: ['reason'],
};

function orphanRefusal(...orphans: readonly object[]): ApiError {
  return new ApiError(REFUSAL_MESSAGE, 422, undefined, undefined, { reconcile: true, orphans });
}

function template(over: Record<string, unknown> = {}): StateTemplateListItem {
  return {
    kind: 'state-template',
    name: 'notes',
    description: 'A notes fragment',
    parameters: {},
    schema: { type: 'object' },
    regimes: [],
    declarations: {
      schema: { type: 'object', properties: { tag: { type: 'string', title: 'Tag' } } },
    },
    reconcile: { orphans: { content: '.' }, close: { content: '.' } },
    trace: {},
    attached_to: 1,
    shipped_default: false,
    ...over,
  } as unknown as StateTemplateListItem;
}

function withCloseInput(schema: object): StateTemplateListItem {
  return template({
    reconcile: { orphans: { content: '.' }, close: { content: '.' }, input: { schema } },
  });
}

/** The dialog over a landed catalog read, as the Templates tab hands it. */
function DialogOverCatalog({
  of,
  ...props
}: Omit<ComponentProps<typeof EditDeclarationsDialog>, 'catalog'> & {
  readonly of: StateTemplateListItem;
}): ReactNode {
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => [of],
    initialData: [of],
    staleTime: Infinity,
  });
  return <EditDeclarationsDialog {...props} catalog={catalog} />;
}

function openDialog(patchStateAttachment: StubApiClient['patchStateAttachment'], of = template()) {
  const onSaved = vi.fn();
  const attachment = {
    template: 'notes',
    path: ['notes'],
    parameters: {},
    declarations: { tag: 'a' },
  } as unknown as StateAttachment;
  renderWithFullAccess(
    <DialogOverCatalog
      stateName="profile"
      attachment={attachment}
      of={of}
      onClose={vi.fn()}
      onAttempt={vi.fn()}
      onFailed={vi.fn()}
      onSaved={onSaved}
    />,
    { client: { patchStateAttachment } },
  );
  return { onSaved };
}

async function submit(user: UserEvent, name: string): Promise<void> {
  await clickWhenInteractable(user, await screen.findByRole('button', { name }));
}

/**
 * The save is held: it reads as off and a press sends nothing. It is natively disabled while
 * the values cannot be sent, and `aria-disabled` while a field refuses the text typed in it.
 */
async function expectSaveHeld(button: HTMLElement, patch: Mock): Promise<void> {
  expect(button.matches(':disabled, [aria-disabled="true"]')).toBe(true);
  const sent = patch.mock.calls.length;
  fireEvent.click(button);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(patch).toHaveBeenCalledTimes(sent);
}

describe('EditDeclarationsDialog', () => {
  it('saves the declaration values and sends no options', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockResolvedValue({});
    const { onSaved } = openDialog(patch);
    await submit(user, 'Save changes');
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(patch).toHaveBeenCalledWith('profile', 'notes', { declarations: { tag: 'a' } });
  });

  it('shows a refusal that names no records as the form error', async () => {
    const user = userEvent.setup({ delay: null });
    openDialog(
      vi.fn().mockRejectedValue(new ApiError('a declaration value failed validation', 422)),
    );
    await submit(user, 'Save changes');
    expect(await screen.findByText('a declaration value failed validation')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: HEADING })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('lists the records of the refusal and moves focus to them', async () => {
    const user = userEvent.setup({ delay: null });
    openDialog(vi.fn().mockRejectedValue(orphanRefusal(FIRST, SECOND)));
    await submit(user, 'Save changes');

    const section = await screen.findByRole('region', { name: HEADING });
    expect(section).toHaveFocus();
    const [, first, second] = within(section).getAllByRole('row');
    expect(first).toHaveTextContent('t-001threadFirst open note');
    expect(second).toHaveTextContent('t-002threadSecond open note');
    expect(within(section).getByText('First open note')).toHaveAttribute('title', 'n1');
    expect(screen.getByRole('button', { name: 'Close 2 record items and save' })).toBeEnabled();
    expect(screen.queryByText(REFUSAL_MESSAGE)).not.toBeInTheDocument();
  });

  it('a template with no close input retries with an empty one', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    const { onSaved } = openDialog(patch);
    await submit(user, 'Save changes');
    expect(await screen.findByText(NO_INPUT_LINE)).toBeInTheDocument();
    await submit(user, 'Close 1 record item and save');
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', {
      declarations: { tag: 'a' },
      options: { close: {} },
    });
  });

  it('a template with a close input takes it, and holds the save until a required field is given', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    openDialog(patch, withCloseInput(REASON_SCHEMA));
    await submit(user, 'Save changes');
    expect(await screen.findByText(INPUT_LINE)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Close 1 record item and save' });
    await expectSaveHeld(button, patch);

    await user.type(screen.getByLabelText('Reason'), 'moved');
    expect(button).toBeEnabled();
    await submit(user, 'Close 1 record item and save');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(2);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', {
      declarations: { tag: 'a' },
      options: { close: { reason: 'moved' } },
    });
  });

  it('a refused retry shows the server message and keeps the records', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi
      .fn()
      .mockRejectedValueOnce(orphanRefusal(FIRST))
      .mockRejectedValueOnce(new ApiError(CLOSE_INPUT_MESSAGE, 422));
    openDialog(patch, withCloseInput(REASON_SCHEMA));
    await submit(user, 'Save changes');
    await user.type(await screen.findByLabelText('Reason'), 'x');
    await submit(user, 'Close 1 record item and save');
    expect(await screen.findByText(CLOSE_INPUT_MESSAGE)).toBeInTheDocument();
    expect(screen.getByText('First open note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close 1 record item and save' })).toBeEnabled();
  });

  it('a retry refused with other records replaces the list and keeps the close input', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi
      .fn()
      .mockRejectedValueOnce(orphanRefusal(FIRST))
      .mockRejectedValueOnce(orphanRefusal(SECOND, { ...SECOND, id: 'n3', label: 'Third' }));
    openDialog(patch, withCloseInput(REASON_SCHEMA));
    await submit(user, 'Save changes');
    await user.type(await screen.findByLabelText('Reason'), 'moved');
    await submit(user, 'Close 1 record item and save');
    expect(
      await screen.findByRole('button', { name: 'Close 2 record items and save' }),
    ).toBeEnabled();
    expect(screen.queryByText('First open note')).not.toBeInTheDocument();
    expect(screen.getByText('Third')).toBeInTheDocument();
    expect(screen.getByLabelText('Reason')).toHaveValue('moved');
  });

  it('changing a declaration drops the list, which described the earlier values', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    openDialog(patch);
    await submit(user, 'Save changes');
    await screen.findByRole('region', { name: HEADING });
    await user.type(screen.getByLabelText('Tag'), 'b');
    expect(screen.queryByRole('region', { name: HEADING })).not.toBeInTheDocument();
    await submit(user, 'Save changes');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(2);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', { declarations: { tag: 'ab' } });
  });

  it.each([
    ['an open schema', {}],
    ['an object with no declared fields', { type: 'object' }],
  ])('holds the save until a free-form close input is an object: %s', async (_name, schema) => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    openDialog(patch, withCloseInput(schema));
    await submit(user, 'Save changes');
    const button = await screen.findByRole('button', { name: 'Close 1 record item and save' });
    await expectSaveHeld(button, patch);
    expect(screen.getAllByText(NOT_AN_OBJECT_MESSAGE)).toHaveLength(1);

    const editor = screen.getByRole('textbox', { name: /JSON$/ });
    await user.type(editor, '4');
    await expectSaveHeld(button, patch);
    expect(editor).toHaveFocus();
    expect(screen.getAllByText(NOT_AN_OBJECT_MESSAGE)).toHaveLength(1);

    await user.clear(editor);
    await user.type(editor, '{{}');
    expect(screen.queryByText(NOT_AN_OBJECT_MESSAGE)).not.toBeInTheDocument();
    await submit(user, 'Close 1 record item and save');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(2);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', {
      declarations: { tag: 'a' },
      options: { close: {} },
    });
  });

  it('holds the save until a variant is selected, and says so', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    openDialog(
      patch,
      withCloseInput({
        oneOf: [
          { type: 'object', title: 'Note', properties: { note: { type: 'string' } } },
          {
            type: 'object',
            title: 'Code',
            properties: { code: { type: 'integer' } },
            required: ['code'],
          },
        ],
      }),
    );
    await submit(user, 'Save changes');
    const button = await screen.findByRole('button', { name: 'Close 1 record item and save' });
    await expectSaveHeld(button, patch);
    expect(screen.getByText(NOT_AN_OBJECT_MESSAGE)).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'Code' }));
    expect(screen.queryByText(NOT_AN_OBJECT_MESSAGE)).not.toBeInTheDocument();
    await submit(user, 'Close 1 record item and save');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(2);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', {
      declarations: { tag: 'a' },
      options: { close: { code: 0 } },
    });
  });

  it('hands the focus from a field to the held Save button when Enter starts the save', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn(() => new Promise<never>(() => undefined));
    openDialog(patch);
    await user.click(await screen.findByLabelText('Tag'));
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.keyboard('{Enter}');
    await pressHeld(save);
    await user.keyboard('{Enter}');
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('takes no edit while a save is in flight, so its refusal answers the values shown', async () => {
    const user = userEvent.setup({ delay: null });
    let refuse: (error: unknown) => void = () => undefined;
    const patch = vi.fn().mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    openDialog(patch);
    await submit(user, 'Save changes');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });
    const tag = screen.getByLabelText('Tag');
    expect(tag).toBeDisabled();
    await user.type(tag, 'b');
    refuse(orphanRefusal(FIRST));
    await screen.findByRole('region', { name: HEADING });
    expect(tag).toHaveValue('a');
    expect(tag).toBeEnabled();
  });

  it('takes no file dropped while the save runs, and lists the records of its refusal', async () => {
    const user = userEvent.setup({ delay: null });
    let refuse: (error: unknown) => void = () => undefined;
    const patch = vi.fn().mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    openDialog(
      patch,
      template({
        declarations: {
          schema: {
            type: 'object',
            properties: { file: { type: 'string', format: 'data-url' } },
          },
        },
      }),
    );
    await submit(user, 'Save changes');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });
    const read = vi.spyOn(FileReader.prototype, 'readAsDataURL');
    onTestFinished(() => {
      read.mockRestore();
    });
    fireEvent.drop(screen.getByText(/^Drag & drop a file here/), {
      dataTransfer: { files: [new File(['x'], 'x.txt', { type: 'text/plain' })] },
    });
    refuse(orphanRefusal(FIRST));
    await screen.findByRole('region', { name: HEADING });
    expect(read).not.toHaveBeenCalled();
  });

  it('replaces the list whole when records share subject, kind and id', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup({ delay: null });
    const unnamed = { subject: 't-001', kind: 'thread', id: null };
    const patch = vi
      .fn()
      .mockRejectedValueOnce(
        orphanRefusal({ ...unnamed, label: 'One' }, { ...unnamed, label: 'Two' }),
      )
      .mockRejectedValueOnce(orphanRefusal(SECOND));
    openDialog(patch);
    await submit(user, 'Save changes');
    await submit(user, 'Close 2 record items and save');
    await screen.findByRole('button', { name: 'Close 1 record item and save' });
    const section = screen.getByRole('region', { name: HEADING });
    expect(within(section).getAllByRole('row')).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('names each required field that is missing', async () => {
    const user = userEvent.setup({ delay: null });
    openDialog(
      vi.fn().mockRejectedValue(orphanRefusal(FIRST)),
      withCloseInput({
        type: 'object',
        properties: {
          reason: { type: 'string', title: 'Reason' },
          notify: { type: 'boolean', title: 'Notify' },
        },
        required: ['reason', 'notify'],
      }),
    );
    await submit(user, 'Save changes');
    const button = await screen.findByRole('button', { name: 'Close 1 record item and save' });
    expect(screen.getByText('"notify" is required')).toBeInTheDocument();
    expect(screen.getByText('"reason" is required')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Notify'));
    expect(screen.queryByText('"notify" is required')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Reason'), 'x');
    expect(screen.queryByText('"reason" is required')).not.toBeInTheDocument();
    expect(button).toBeEnabled();
  });

  it('an optional group whose required text is typed and cleared releases the save', async () => {
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValueOnce(orphanRefusal(FIRST)).mockResolvedValueOnce({});
    openDialog(
      patch,
      withCloseInput({
        type: 'object',
        properties: {
          group: {
            type: 'object',
            properties: { name: { type: 'string', title: 'Name' } },
            required: ['name'],
          },
        },
      }),
    );
    await submit(user, 'Save changes');
    const name = await screen.findByLabelText('Name');
    await user.type(name, 'x');
    await user.clear(name);
    await submit(user, 'Close 1 record item and save');
    await waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(2);
    });
    expect(patch).toHaveBeenLastCalledWith('profile', 'notes', {
      declarations: { tag: 'a' },
      options: { close: { group: { name: '' } } },
    });
  });

  it('says why a close input that admits no finite value cannot be filled', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup({ delay: null });
    const patch = vi.fn().mockRejectedValue(orphanRefusal(FIRST));
    openDialog(
      patch,
      withCloseInput({
        type: 'object',
        properties: { next: { $ref: '#' } },
        required: ['next'],
      }),
    );
    await submit(user, 'Save changes');
    expect(
      await screen.findByText(/The close program of template 'notes' cannot be given an input:/),
    ).toBeInTheDocument();
    await expectSaveHeld(
      screen.getByRole('button', { name: 'Close 1 record item and save' }),
      patch,
    );
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
