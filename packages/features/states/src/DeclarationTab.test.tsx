/**
 * The declaration editor: the create dialog PUTs a new state, and every save is a
 * declaration PUT. A schema that narrows the stored one is refused, which opens the
 * migration program; the program travels with the next save, whose answer says how many
 * records it rewrote or which record it failed on. Any other refusal shows by Save.
 */
import { ApiError, type StateDetail } from '@tai42/api-client';
import { heldWrite, settleReads, unheldLineEnds } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DeclarationTab, DeclareStateDialog } from './DeclarationTab';
import { stateDetailKey } from './keys';
import {
  badProgram,
  migrationFailed,
  narrows,
  NARROWS_MESSAGE,
  PROGRAM_MESSAGE,
} from './migration-refusals-fixtures';
import { seedSchemaViews } from './schema-views-fixtures';
import {
  fullProjection,
  renderWithProviders,
  sharedByAnother,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function detail(over: Record<string, unknown> = {}): StateDetail {
  return {
    name: 'profile',
    description: 'A person profile',
    schema: { type: 'object' },
    subject_kinds: ['person'],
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

/** The declaration PUT's answer. */
function saved(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...detail(), held: [], version: 1, migrated: null, ...over };
}

/** Storage-presence + template-list stubs the schema field's picker reads. Absent by default
 * (the schema field then edits its inline JSON body alone). */
function withStorage(
  client: StubApiClient,
  present = false,
  templates: string[] = [],
): StubApiClient {
  return {
    getStorageInfo: vi.fn().mockResolvedValue({ present, provider: null, module: null }),
    listTemplates: vi.fn().mockResolvedValue(templates),
    listStates: vi.fn().mockResolvedValue([]),
    ...client,
  };
}

describe('DeclareStateDialog', () => {
  it('opens with its declaration fields open to edit', async () => {
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={vi.fn()} onCreated={vi.fn()} />,
      { client: withStorage({}), projection: fullProjection() },
    );
    expect(await screen.findByLabelText('Base schema JSON')).toBeEnabled();
    expect(screen.getByLabelText('Subject kinds')).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Default subject kind' })).toBeEnabled();
    expect(screen.getByLabelText('Retention (days)')).toBeEnabled();
  });

  it('says what a blank retention does', async () => {
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={vi.fn()} onCreated={vi.fn()} />,
      { client: withStorage({}), projection: fullProjection() },
    );
    expect(await screen.findByLabelText('Retention (days)')).toHaveAccessibleDescription(
      "Records older than this are pruned. Blank uses the deployment's default retention; with no default, records are kept forever.",
    );
  });

  it('PUTs a new state and reports the created name', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    const onCreated = vi.fn();
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={vi.fn()} onCreated={onCreated} />,
      {
        client: withStorage({ putState }),
      },
    );

    await user.type(screen.getByLabelText('Name'), 'profile');
    // Add the subject kind; the default kind auto-fills to the first kind.
    await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');

    await user.click(screen.getByRole('button', { name: 'Declare' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect(putState.mock.calls[0]?.[0]).toBe('profile');
    expect(onCreated).toHaveBeenCalledWith('profile');
  });

  it('shows a refused declare in the dialog, which stays open', async () => {
    const user = userEvent.setup({ delay: null });
    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={onClose} onCreated={onCreated} />,
      {
        client: withStorage({
          putState: vi.fn().mockRejectedValue(new ApiError('state store is down', 503)),
        }),
      },
    );

    await user.type(screen.getByLabelText('Name'), 'profile');
    await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
    await user.click(screen.getByRole('button', { name: 'Declare' }));

    expect(await screen.findByText('state store is down')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('DeclareStateDialog name', () => {
  const RULE = 'Lowercase letters, digits, `_` and `-` only.';

  it.each([
    ['0-a_b', true],
    ['a', true],
    ['_a', false],
    ['-a', false],
    ['Ab', false],
    ['a b', false],
    ['a.b', false],
  ])('takes %s as the platform does: %s', async (name, taken) => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={vi.fn()} onCreated={vi.fn()} />,
      { client: withStorage({}) },
    );
    await user.type(screen.getByLabelText('Name'), name);
    await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
    expect(screen.queryByText(RULE) === null).toBe(taken);
    const declare = screen.getByRole('button', { name: 'Declare' });
    if (taken) expect(declare).toBeEnabled();
    else expect(declare).toBeDisabled();
  });
});

describe('DeclareStateDialog on a name in use', () => {
  async function declareProfile(client: StubApiClient) {
    const user = userEvent.setup({ delay: null });
    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <DeclareStateDialog onFailed={vi.fn()} onClose={onClose} onCreated={onCreated} />,
      { client: withStorage(client) },
    );
    await user.type(screen.getByLabelText('Name'), 'profile');
    await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
    await user.click(screen.getByRole('button', { name: 'Declare' }));
    return { user, onCreated, onClose };
  }

  it('refuses it in the dialog, writes nothing, and declares under another name', async () => {
    const putState = vi.fn().mockResolvedValue(saved({ name: 'profile2' }));
    const { user, onCreated, onClose } = await declareProfile({
      listStates: vi.fn().mockResolvedValue([detail()]),
      putState,
    });
    expect(await screen.findByText('A state named “profile” already exists.')).toBeInTheDocument();
    expect(putState).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), '2{Enter}');
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith('profile2');
    });
    expect(putState).toHaveBeenCalledOnce();
  });

  it("shows the platform's own words on a name another person holds", async () => {
    const refusal = 'state profile is not yours or does not exist';
    const { onCreated } = await declareProfile({
      putState: vi.fn().mockRejectedValue(new ApiError(refusal, 404)),
    });
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('writes nothing while it cannot read the names in use', async () => {
    const putState = vi.fn();
    await declareProfile({
      listStates: vi.fn().mockRejectedValue(new ApiError('state store is down', 503)),
      putState,
    });
    expect(await screen.findByText('state store is down')).toBeInTheDocument();
    expect(putState).not.toHaveBeenCalled();
  });
});

/** A declaration using every field: an inline schema, two subject kinds and a retention. */
const DECLARED = detail({
  schema: { type: 'object', properties: { nickname: { type: 'string' } } },
  subject_kinds: ['person', 'team'],
  default_subject_kind: 'team',
  retention_days: 30,
});

/** Every control that edits the declaration; the schema's preview is a sample and edits nothing. */
function declarationFields(): HTMLElement[] {
  return [
    screen.getByLabelText('Base schema JSON'),
    screen.getByLabelText('Subject kinds'),
    screen.getByRole('button', { name: 'Add tag' }),
    screen.getByRole('button', { name: 'Remove tag person' }),
    screen.getByRole('button', { name: 'Remove tag team' }),
    screen.getByRole('combobox', { name: 'Default subject kind' }),
    screen.getByLabelText('Retention (days)'),
  ];
}

describe('DeclarationTab', () => {
  // A schema that adds a property, forcing a dirty base-schema change in the editor.
  const CHANGED_SCHEMA = '{"type":"object","properties":{"a":{"type":"string"}}}';

  it('a change on an empty state saves through the declaration PUT', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }), putState }),
      projection: fullProjection(),
    });
    await user.type(await screen.findByLabelText('Retention (days)'), '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
  });

  it('sends nothing while the retention is no number, and says so at its field', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }), putState }),
      projection: fullProjection(),
    });
    const days = await screen.findByLabelText('Retention (days)');
    await user.type(days, '30');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(days, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(days, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(days).toHaveAccessibleDescription(/Enter a number$/);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    expect(putState).not.toHaveBeenCalled();
  });

  it('keeps the focus on Save once a landed save leaves nothing changed, and takes no second press', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    const client = withStorage({
      getStateStats: vi.fn().mockResolvedValue({ records: 0 }),
      putState,
    });
    const Tab = (): ReactNode => {
      const [state, setState] = useState(detail());
      return (
        <>
          <DeclarationTab state={state} writeEnds={unheldLineEnds} />
          <button
            type="button"
            onClick={() => {
              setState(detail({ retention_days: 30 }));
            }}
          >
            Read again
          </button>
        </>
      );
    };
    renderWithProviders(<Tab />, { client, projection: fullProjection() });
    await user.type(await screen.findByLabelText('Retention (days)'), '30');
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(putState).toHaveBeenCalledOnce();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }));

    await waitFor(() => {
      expect(save).toHaveTextContent(/^Save$/);
    });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveFocus();
    expect(save).not.toHaveAttribute('disabled');
    await user.keyboard('{Enter}');
    expect(putState).toHaveBeenCalledOnce();
  });

  it('keeps the focus on Save, free to press again, after a refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const write = heldWrite();
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({
        getStateStats: vi.fn().mockResolvedValue({ records: 0 }),
        putState: write.write,
      }),
      projection: fullProjection(),
    });
    await user.type(await screen.findByLabelText('Retention (days)'), '30');
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(save).toHaveAttribute('aria-disabled', 'true');
    });
    await write.refuse(new ApiError('refused', 409));

    expect(await screen.findByText('refused')).toBeInTheDocument();
    expect(save).toHaveFocus();
    expect(save).toBeEnabled();
    expect(save).not.toHaveAttribute('aria-disabled');
  });

  it('a refused schema change over existing records surfaces the server message', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi
      .fn()
      .mockRejectedValue(
        new ApiError('state "profile" has records; cannot remove or change a declared field', 409),
      );
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 3 }), putState }),
      projection: fullProjection(),
    });

    fireEvent.change(await screen.findByLabelText('Base schema JSON'), {
      target: { value: CHANGED_SCHEMA },
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(putState).toHaveBeenCalledTimes(1);
    });
    // The 409 is shown plainly; there is no second door the save silently takes.
    expect(
      await screen.findByText(
        'state "profile" has records; cannot remove or change a declared field',
      ),
    ).toBeInTheDocument();
  });

  it('a subject change over existing records saves through the declaration PUT', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 3 }), putState }),
      projection: fullProjection(),
    });
    await user.type(await screen.findByRole('textbox', { name: 'Subject kinds' }), 'thread{Enter}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
  });

  it.each([
    { who: 'with', admin: true, stands: 'Migration program · none' },
    { who: 'without', admin: false, stands: 'Saving a declaration is outside your access.' },
  ])('shows the attached subtrees to a caller $who the write', async ({ admin, stands }) => {
    const withAttachment = detail({
      attachments: [{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }],
    });
    renderWithProviders(<DeclarationTab state={withAttachment} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin }),
    });
    await screen.findByText(stands);
    expect(screen.getByRole('group', { name: 'Attached subtrees' })).toHaveTextContent('notes');
  });

  it('a 501 on the stats read shows FeatureDisabled', async () => {
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: { getStateStats: vi.fn().mockRejectedValue(new ApiError('no store', 501)) },
    });
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it('round-trips a stored-reference base schema through the declaration PUT', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue(saved());
    const state = detail({
      schema: { id: 'profile-schema' },
      effective_schema: { type: 'object', properties: { nickname: { type: 'string' } } },
    });
    renderWithProviders(<DeclarationTab state={state} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }), putState }),
      projection: fullProjection(),
    });
    // A dirty change elsewhere enables Save; the untouched stored-reference schema is written
    // back to the wire body verbatim (the union arm, not a resolved dict).
    await user.type(await screen.findByLabelText('Retention (days)'), '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect((putState.mock.calls[0]?.[1] as { schema: unknown }).schema).toEqual({
      id: 'profile-schema',
    });
  });

  it('renders a stored-reference base schema with its resolved effective schema', async () => {
    const state = detail({
      schema: { id: 'profile-schema' },
      effective_schema: { type: 'object', properties: { nickname: { type: 'string' } } },
    });
    renderWithProviders(<DeclarationTab state={state} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection(),
    });
    await screen.findByRole('button', { name: 'Save' });
    // The stored reference is shown (once storage presence resolves), and the platform-resolved
    // effective schema is rendered read-only beneath it under the resolution caption.
    expect(await screen.findByText('profile-schema')).toBeInTheDocument();
    expect(screen.getByText('Resolved from the template.')).toBeInTheDocument();
    expect(screen.getByText('Resolved schema')).toBeInTheDocument();
  });

  it('shows a caller without the write the whole declaration as content, with no field', async () => {
    renderWithProviders(<DeclarationTab state={DECLARED} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin: false }),
    });
    expect(
      await screen.findByText('Saving a declaration is outside your access.'),
    ).toBeInTheDocument();
    const schema = screen.getByRole('group', { name: 'Base schema' });
    expect(schema).toHaveTextContent('nickname');
    expect(schema).toHaveTextContent('"string"');
    expect(within(schema).getByRole('button', { name: 'Copy' })).toBeEnabled();
    expect(screen.getByRole('group', { name: 'Subject kinds' })).toHaveTextContent('person, team');
    expect(screen.getByRole('group', { name: 'Default subject kind' })).toHaveTextContent('team');
    expect(screen.getByRole('group', { name: 'Retention' })).toHaveTextContent('30 days');
    expect(screen.queryByText('Resolved schema')).not.toBeInTheDocument();
    for (const role of ['textbox', 'combobox', 'spinbutton', 'radio']) {
      expect(screen.queryByRole(role)).not.toBeInTheDocument();
    }
  });

  it("shows another person's declaration as content to a caller with the write", async () => {
    renderWithProviders(
      <DeclarationTab state={{ ...DECLARED, ...sharedByAnother }} writeEnds={unheldLineEnds} />,
      {
        client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
        projection: fullProjection(),
      },
    );
    await settleReads();
    expect(screen.getByText('Saving a declaration is outside your access.')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Base schema' })).toHaveTextContent('nickname');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('says so where the declaration has no base schema and no retention of its own', async () => {
    const state = detail({ schema: {}, retention_days: null });
    renderWithProviders(<DeclarationTab state={state} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin: false }),
    });
    expect(await screen.findByRole('group', { name: 'Base schema' })).toHaveTextContent('—');
    expect(screen.getByRole('group', { name: 'Retention' })).toHaveTextContent(
      "The deployment's default retention; with no default, records are kept forever.",
    );
  });

  /** The Declaration tab of a writer whose deployment holds one stored template, `other`. */
  function renderWriter(schema: unknown, putState = vi.fn().mockResolvedValue(saved())) {
    renderWithProviders(<DeclarationTab state={detail({ schema })} writeEnds={unheldLineEnds} />, {
      client: withStorage(
        { getStateStats: vi.fn().mockResolvedValue({ records: 0 }), putState },
        true,
        ['other', 'profile-schema'],
      ),
      projection: fullProjection(),
    });
    return putState;
  }

  async function lookAtStoredAndBack(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(await screen.findByRole('radio', { name: 'Stored template' }));
    await user.click(screen.getByRole('radio', { name: 'Inline text' }));
  }

  it.each([
    { form: 'a schema', schema: DECLARED.schema, name: 'Base schema JSON', box: /nickname/ },
    {
      form: 'a template text',
      schema: { content: '{{ base }}', kwargs: { n: '7' } },
      name: 'Base schema',
      box: /^\{\{ base \}\}$/,
    },
  ])('keeps $form through a look at the stored source', async (given) => {
    const user = userEvent.setup({ delay: null });
    const putState = renderWriter(given.schema);
    await lookAtStoredAndBack(user);
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: given.name });
    expect(box.value).toMatch(given.box);
    await user.type(screen.getByLabelText('Retention (days)'), '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect((putState.mock.calls[0]?.[1] as { schema: unknown }).schema).toEqual(given.schema);
  });

  it('saves a render parameter added to a template text', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = renderWriter({ content: '{{ base }}' });
    await user.click(await screen.findByRole('button', { name: 'Add render parameters' }));
    await user.type(screen.getByLabelText('Base schema render parameters key 1'), 'k');
    await user.type(screen.getByLabelText('Base schema render parameters value 1'), '7');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect((putState.mock.calls[0]?.[1] as { schema: unknown }).schema).toEqual({
      content: '{{ base }}',
      kwargs: { k: 7 },
    });
  });

  it('offers render parameters for a stored source and none for a schema written in place', async () => {
    const user = userEvent.setup({ delay: null });
    renderWriter(DECLARED.schema);
    await user.click(await screen.findByRole('radio', { name: 'Stored template' }));
    expect(screen.getByRole('button', { name: 'Add render parameters' })).toBeEnabled();
    await user.click(screen.getByRole('radio', { name: 'Inline text' }));
    expect(screen.queryByRole('button', { name: 'Add render parameters' })).not.toBeInTheDocument();
  });

  it('shows no resolved schema beside a schema written in place', async () => {
    renderWriter(DECLARED.schema);
    expect(await screen.findByLabelText('Base schema JSON')).toBeEnabled();
    expect(screen.queryByRole('group', { name: 'Resolved schema' })).not.toBeInTheDocument();
  });

  it('opens a declaration without a base schema on an empty box', async () => {
    renderWriter({});
    expect(await screen.findByLabelText('Base schema JSON')).toHaveValue('');
  });

  it('takes the text written in the place of a stored template as the schema itself', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = renderWriter({ id: 'profile-schema', kwargs: { locale: 'en' } });
    await user.click(await screen.findByRole('radio', { name: 'Inline text' }));
    const box = screen.getByRole('textbox', { name: 'Base schema JSON' });
    fireEvent.change(box, { target: { value: '{ "type": ' } });
    expect(box).toBeInvalid();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(box, { target: { value: JSON.stringify(DECLARED.schema) } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect((putState.mock.calls[0]?.[1] as { schema: unknown }).schema).toEqual(DECLARED.schema);
  });

  it('keeps text that does not parse, and its message, through a look at the stored source', async () => {
    const user = userEvent.setup({ delay: null });
    renderWriter(DECLARED.schema);
    await screen.findByRole('radio', { name: 'Stored template' });
    const typed = '{ "type": "object", ';
    fireEvent.change(screen.getByLabelText('Base schema JSON'), { target: { value: typed } });
    await lookAtStoredAndBack(user);
    expect(screen.getByLabelText('Base schema JSON')).toHaveValue(typed);
    expect(screen.getByLabelText('Base schema JSON')).toBeInvalid();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows the resolved schema of the saved template alone', async () => {
    const user = userEvent.setup({ delay: null });
    renderWriter({ id: 'profile-schema' });
    await screen.findByRole('radio', { name: 'Stored template' });
    expect(await screen.findByRole('group', { name: 'Resolved schema' })).toBeInTheDocument();
    const pick = async (name: string): Promise<void> => {
      await user.click(await screen.findByRole('combobox', { name: 'Base schema' }));
      await user.click(await screen.findByRole('option', { name }));
    };
    await pick('other');
    expect(screen.queryByRole('group', { name: 'Resolved schema' })).not.toBeInTheDocument();
    await pick('profile-schema');
    expect(screen.getByRole('group', { name: 'Resolved schema' })).toBeInTheDocument();
  });

  it('names a retention of one day in the singular', async () => {
    renderWithProviders(
      <DeclarationTab state={detail({ retention_days: 1 })} writeEnds={unheldLineEnds} />,
      {
        client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
        projection: fullProjection({ admin: false }),
      },
    );
    expect(await screen.findByRole('group', { name: 'Retention' })).toHaveTextContent(/1 day$/);
  });

  const TEMPLATE_TEXT = '{"type":"object","properties":{{ fields | tojson }}}';
  const TEXT_STATE = detail({
    schema: { content: TEMPLATE_TEXT, kwargs: { fields: { nickname: { type: 'string' } } } },
    effective_schema: { type: 'object', properties: { nickname: { type: 'string' } } },
  });

  it('shows a caller without the write a template text and the schema it resolves to', async () => {
    renderWithProviders(<DeclarationTab state={TEXT_STATE} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin: false }),
    });
    await screen.findByText('Saving a declaration is outside your access.');
    const base = screen.getByRole('group', { name: 'Base schema' });
    expect(within(base).getByText('Template text')).toBeInTheDocument();
    expect(within(base).getByText(TEMPLATE_TEXT)).toBeInTheDocument();
    expect(within(base).getByText('fields')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Resolved schema' })).toHaveTextContent('nickname');
  });

  it.each([
    { text: 'is no JSON before it is rendered', content: TEMPLATE_TEXT },
    { text: 'is JSON as it stands', content: '{"properties":{"{{ fields }}":{}}}' },
  ])('edits a template text that $text as the template it is', async ({ content }) => {
    const user = userEvent.setup({ delay: null });
    const putState = renderWriter({ content, kwargs: { fields: 'colour' } });
    const box = await screen.findByRole('textbox', { name: 'Base schema' });
    expect(box).toHaveValue(content);
    expect(box).toHaveAccessibleDescription(
      'Template text. Rendered with its parameters, it must give the schema as JSON.',
    );
    expect(screen.getByRole('group', { name: 'Resolved schema' })).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, ' ');
    expect(screen.getByLabelText('Base schema render parameters key 1')).toHaveValue('fields');
    expect(screen.getByRole('alert')).toHaveTextContent(/^These parameters are left out/);
    fireEvent.change(box, { target: { value: `${content}\n` } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putState).toHaveBeenCalled();
    });
    expect((putState.mock.calls[0]?.[1] as { schema: unknown }).schema).toEqual({
      content: `${content}\n`,
      kwargs: { fields: 'colour' },
    });
  });

  it('says a subject kind is needed once the last one is removed', async () => {
    const user = userEvent.setup({ delay: null });
    renderWriter(DECLARED.schema);
    const needed = 'A state serves at least one subject family: add its kind.';
    await screen.findByRole('button', { name: 'Save' });
    expect(screen.queryByText(needed)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove tag person' }));
    expect(screen.getByText(needed)).toBeInTheDocument();
  });

  it('keeps the resolved schema of a stored reference usable to a caller without the write', async () => {
    const state = detail({
      schema: { id: 'profile-schema' },
      effective_schema: { type: 'object', properties: { nickname: { type: 'string' } } },
    });
    renderWithProviders(<DeclarationTab state={state} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin: false }),
    });
    expect(await screen.findByText('profile-schema')).toBeInTheDocument();
    const resolved = screen.getByRole('group', { name: 'Resolved schema' });
    expect(within(resolved).getByRole('button', { name: 'Expand all' })).toBeEnabled();
    expect(within(resolved).getByRole('button', { name: 'Copy' })).toBeEnabled();
  });

  it('keeps every field open to a caller with the write', async () => {
    renderWithProviders(<DeclarationTab state={DECLARED} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection(),
    });
    await screen.findByRole('button', { name: 'Save' });
    await screen.findByLabelText('Base schema JSON');
    for (const field of declarationFields()) expect(field).toBeEnabled();
  });
});

describe('DeclarationTab over a newer read of the state', () => {
  const NEWER = detail({
    schema: { type: 'object', properties: { colour: { type: 'string' } } },
    subject_kinds: ['person', 'team'],
    default_subject_kind: 'team',
    retention_days: 7,
  });

  function schemaBox(): HTMLTextAreaElement {
    return screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Base schema JSON' });
  }

  /** The tab of a writer; `read` hands it the state as the page has read it again. */
  async function renderRead(putState: StubApiClient['putState'] = vi.fn()) {
    let read: (next: StateDetail) => void = () => undefined;
    const Tab = (): ReactNode => {
      const [state, setState] = useState(detail());
      read = setState;
      return <DeclarationTab state={state} writeEnds={unheldLineEnds} />;
    };
    renderWithProviders(<Tab />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }), putState }),
      projection: fullProjection(),
    });
    await screen.findByLabelText('Base schema JSON');
    return (next: StateDetail): void => {
      act(() => {
        read(next);
      });
    };
  }

  it('fills an unchanged form with it, and Save stays closed', async () => {
    const read = await renderRead();
    read(NEWER);
    expect(schemaBox().value).toMatch(/colour/);
    expect(screen.getByRole('button', { name: 'Remove tag team' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Default subject kind' })).toHaveTextContent(
      'team',
    );
    expect(screen.getByLabelText('Retention (days)')).toHaveValue(7);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('keeps a changed form as typed, and takes it once the change is undone', async () => {
    const user = userEvent.setup({ delay: null });
    const read = await renderRead();
    const retention = screen.getByLabelText('Retention (days)');
    await user.type(retention, '30');
    read(NEWER);
    expect(retention).toHaveValue(30);
    expect(schemaBox().value).not.toMatch(/colour/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();

    await user.clear(retention);
    expect(retention).toHaveValue(7);
    expect(schemaBox().value).toMatch(/colour/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('keeps schema text that does not parse', async () => {
    const read = await renderRead();
    fireEvent.change(schemaBox(), { target: { value: '{ "type": ' } });
    read(NEWER);
    expect(schemaBox()).toHaveValue('{ "type": ');
  });

  it('keeps the focus in the schema box over a read that leaves the schema as it is', async () => {
    const read = await renderRead();
    schemaBox().focus();
    read(detail({ retention_days: 7 }));
    expect(screen.getByLabelText('Retention (days)')).toHaveValue(7);
    expect(schemaBox()).toHaveFocus();
  });

  it('closes Save once a save has landed, and then shows what was stored', async () => {
    const user = userEvent.setup({ delay: null });
    const read = await renderRead(vi.fn().mockResolvedValue(saved()));
    await user.type(screen.getByLabelText('Retention (days)'), '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    });
    expect(screen.getByLabelText('Retention (days)')).toHaveValue(30);
    read(NEWER);
    expect(screen.getByLabelText('Retention (days)')).toHaveValue(7);
  });
});

describe('DeclarationTab migration program', () => {
  const NARROWED_SCHEMA = '{"type":"object","properties":{}}';

  function renderTab(putState: StubApiClient['putState']) {
    return renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 2 }), putState }),
      projection: fullProjection(),
    });
  }

  async function narrow(): Promise<void> {
    fireEvent.change(await screen.findByLabelText('Base schema JSON'), {
      target: { value: NARROWED_SCHEMA },
    });
  }

  async function save(): Promise<void> {
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Save' }));
  }

  function typeProgram(program: string): void {
    fireEvent.change(screen.getByLabelText('Migration program'), { target: { value: program } });
  }

  it('is collapsed and labelled none until opened', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(vi.fn());
    const label = await screen.findByText('Migration program · none');
    expect(screen.getByTestId('migration-program')).not.toHaveAttribute('open');
    await user.click(label);
    expect(screen.getByTestId('migration-program')).toHaveAttribute('open');
    expect(screen.getByLabelText('Migration program')).toHaveAccessibleDescription(
      "A jq program that rewrites every stored record to fit the new schema. It reads the document as . and the record's subject as $subject. Nothing changes unless every record fits.",
    );
    typeProgram('.');
    expect(screen.queryByText('Migration program · none')).not.toBeInTheDocument();
  });

  it('opens on the narrowing refusal, which shows above it', async () => {
    const putState = vi.fn().mockRejectedValue(narrows());
    renderTab(putState);
    await narrow();
    await save();
    const refusal = await screen.findByText(NARROWS_MESSAGE);
    const section = screen.getByTestId('migration-program');
    expect(section).toHaveAttribute('open');
    expect(refusal.compareDocumentPosition(section)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('Migration program · none')).toHaveFocus();
    // No program was typed: the save named no migration.
    expect(putState.mock.calls[0]?.[2]).toBeUndefined();
  });

  it('stays collapsed on another 409', async () => {
    renderTab(vi.fn().mockRejectedValue(new ApiError('saves are held', 409)));
    await narrow();
    await save();
    expect(await screen.findByText('saves are held')).toBeInTheDocument();
    expect(screen.getByTestId('migration-program')).not.toHaveAttribute('open');
  });

  it('sends the program, says what it rewrote, clears it and refreshes every view of the state', async () => {
    const putState = vi
      .fn()
      .mockRejectedValueOnce(narrows())
      .mockResolvedValueOnce(saved({ version: 2, migrated: 2 }));
    const { queryClient } = renderTab(putState);
    await narrow();
    const notRefreshed = seedSchemaViews(queryClient, 'profile');
    await save();
    await screen.findByText(NARROWS_MESSAGE);
    typeProgram('del(.note)');
    await save();

    expect(await screen.findByText('Saved. 2 records rewritten to version 2.')).toBeInTheDocument();
    expect(putState.mock.calls[1]?.[2]).toEqual({ program: 'del(.note)' });
    expect(screen.getByLabelText('Migration program')).toHaveValue('');
    expect(screen.queryByText(NARROWS_MESSAGE)).not.toBeInTheDocument();
    expect(notRefreshed()).toEqual([]);
  });

  it('keeps the program typed on while the save runs, which the next save sends', async () => {
    const user = userEvent.setup({ delay: null });
    const put = heldWrite();
    renderTab(put.write);
    await narrow();
    await user.click(screen.getByText('Migration program · none'));
    const program = screen.getByLabelText('Migration program');
    await user.type(program, '.a');
    await save();
    await user.type(program, 'b');
    await put.land(saved({ version: 2, migrated: 2 }));

    expect(screen.getByText('Saved. 2 records rewritten to version 2.')).toBeInTheDocument();
    expect(program).toHaveValue('.ab');
    await user.type(screen.getByLabelText('Retention (days)'), '30');
    await save();
    expect(put.write.mock.calls.map((call) => call[2])).toEqual([
      { program: '.a' },
      { program: '.ab' },
    ]);
  });

  it('says one record in the singular', async () => {
    renderTab(vi.fn().mockResolvedValue(saved({ version: 4, migrated: 1 })));
    await narrow();
    await save();
    expect(await screen.findByText('Saved. 1 record rewritten to version 4.')).toBeInTheDocument();
  });

  it.each([null, 0])('shows no saved line when the save rewrote %s records', async (migrated) => {
    const putState = vi.fn().mockResolvedValue(saved({ migrated }));
    const { queryClient } = renderTab(putState);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await narrow();
    await save();
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: stateDetailKey('profile') });
    });
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
  });

  it('names the record a program failed on and keeps the program', async () => {
    renderTab(vi.fn().mockRejectedValueOnce(narrows()).mockRejectedValueOnce(migrationFailed()));
    await narrow();
    await save();
    await screen.findByText(NARROWS_MESSAGE);
    typeProgram('.');
    await save();
    expect(
      await screen.findByText(
        'Migration failed on subject thread t-1 · agent assistant: title is required. Nothing was changed.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Migration program')).toHaveValue('.');
    expect(screen.getByTestId('migration-program')).toHaveAttribute('open');
  });

  it('shows a program that does not compile on the field, and keeps it', async () => {
    renderTab(vi.fn().mockRejectedValue(badProgram()));
    await narrow();
    fireEvent.click(screen.getByText('Migration program · none'));
    typeProgram('.title =');
    await save();
    const message = await screen.findByText(PROGRAM_MESSAGE);
    expect(screen.getByTestId('migration-program')).toContainElement(message);
    expect(screen.getAllByText(PROGRAM_MESSAGE)).toHaveLength(1);
    expect(screen.getByLabelText('Migration program')).toHaveValue('.title =');
  });

  it('offers neither Save nor a program to a caller without the write', async () => {
    renderWithProviders(<DeclarationTab state={detail()} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 2 }) }),
      projection: fullProjection({ admin: false }),
    });
    expect(
      await screen.findByText('Saving a declaration is outside your access.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('migration-program')).not.toBeInTheDocument();
  });
});
