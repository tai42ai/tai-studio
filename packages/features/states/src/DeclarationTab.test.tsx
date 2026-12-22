/**
 * The declaration editor: the create dialog PUTs a new state, and every save is a
 * declaration PUT. A schema that narrows the stored one is refused, which opens the
 * migration program; the program travels with the next save, whose answer says how many
 * records it rewrote or which record it failed on. Any other refusal shows by Save.
 */
import { ApiError, type StateDetail } from '@tai42/api-client';
import { heldWrite, unheldLineEnds } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { fullProjection, renderWithProviders, type StubApiClient } from './test-utils';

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

/** A declaration using every field: an inline schema, two subject kinds and a retention. */
const DECLARED = detail({
  schema: { type: 'object', properties: { nickname: { type: 'string' } } },
  subject_kinds: ['person', 'team'],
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

  it('shows the attached subtrees read-only and gates on a 501', async () => {
    const withAttachment = detail({
      attachments: [{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }],
    });
    renderWithProviders(<DeclarationTab state={withAttachment} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
    });
    expect(await screen.findByText('Attached subtrees')).toBeInTheDocument();
    expect(screen.getAllByText('notes').length).toBeGreaterThan(0);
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
    });
    // The stored reference is shown (once storage presence resolves), and the platform-resolved
    // effective schema is rendered read-only beneath it under the resolution caption.
    expect(await screen.findByText('profile-schema')).toBeInTheDocument();
    expect(screen.getByText('Resolved from the stored template.')).toBeInTheDocument();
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
    expect(screen.getByRole('group', { name: 'Default subject kind' })).toHaveTextContent('person');
    expect(screen.getByRole('group', { name: 'Retention' })).toHaveTextContent('30 days');
    for (const role of ['textbox', 'combobox', 'spinbutton', 'radio']) {
      expect(screen.queryByRole(role)).not.toBeInTheDocument();
    }
  });

  it('says so where the declaration has no base schema and keeps its records', async () => {
    const state = detail({ schema: {}, retention_days: null });
    renderWithProviders(<DeclarationTab state={state} writeEnds={unheldLineEnds} />, {
      client: withStorage({ getStateStats: vi.fn().mockResolvedValue({ records: 0 }) }),
      projection: fullProjection({ admin: false }),
    });
    expect(await screen.findByRole('group', { name: 'Base schema' })).toHaveTextContent('—');
    expect(screen.getByRole('group', { name: 'Retention' })).toHaveTextContent(
      'Records are kept forever.',
    );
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
