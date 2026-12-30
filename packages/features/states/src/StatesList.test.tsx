/**
 * The states master table: every column renders, `person` shows a primary badge, the
 * Consumers column loads lazily per row (and degrades to `—` on failure), selecting a
 * row navigates `?state=`, the four render states hold, and the Upload door routes a
 * document by its `kind` (a missing kind is a loud alert; a name clash prompts Replace).
 */
import { ApiError, apiRoutes } from '@tai42/api-client';
import { refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { narrows } from './migration-refusals-fixtures';
import { StatesList } from './StatesList';
import {
  clickWhenInteractable,
  fileInput,
  grantedProjection,
  renderWithFullAccess,
  sharedByAnother,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function stateRow(over: Record<string, unknown> = {}) {
  return {
    name: 'profile',
    description: 'A person profile',
    subject_kinds: ['person', 'thread'],
    default_subject_kind: 'person',
    retention_days: null,
    records: 4,
    updated_at: '2026-01-02T00:00:00Z',
    ...unsharedOwnership,
    ...over,
  };
}

/** One hook that holds the state, as `/consumers` answers it. */
const hookHolder = {
  kind: 'hook',
  tag: 'hooks',
  name: 'h1',
  locator: {},
  summary: "hook 'h1' binds state 'profile'",
  owned_kind: null,
};

function listClient(rows: readonly unknown[], over: Partial<StubApiClient> = {}): StubApiClient {
  return {
    listStates: vi.fn().mockResolvedValue(rows),
    getStateTemplate: vi.fn().mockResolvedValue({
      document: { kind: 'state-template', name: 'notes', schema: {} },
      jq: null,
    }),
    getStateStats: vi.fn().mockResolvedValue({ records: 4 }),
    listStateAttachments: vi.fn().mockResolvedValue([
      { template: 'notes', path: [], parameters: {}, declarations: {} },
      { template: 'flags', path: ['meta'], parameters: {}, declarations: {} },
    ]),
    stateConsumers: vi.fn().mockResolvedValue([hookHolder]),
    ...over,
  };
}

describe('StatesList', () => {
  it("keeps the rows over a failed re-read, said on the screen's line", async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([], {
        listStates: vi
          .fn()
          .mockResolvedValueOnce([stateRow()])
          .mockRejectedValue(new ApiError('states down', 502)),
      }),
    });
    expect(await screen.findByTestId('state-row-profile')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText(/^Could not refresh states: .*states down/)).toBeInTheDocument();
    expect(screen.getByTestId('state-row-profile')).toBeInTheDocument();
  });

  it('Refresh reads the list and every count on screen again', async () => {
    const user = userEvent.setup({ delay: null });
    const attached = { template: 'notes', path: [], parameters: {}, declarations: {} };
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([], {
        listStates: vi
          .fn()
          .mockResolvedValueOnce([stateRow()])
          .mockResolvedValue([stateRow({ subject_kinds: ['team'] })]),
        getStateStats: vi
          .fn()
          .mockResolvedValueOnce({ records: 4 })
          .mockResolvedValue({ records: 41 }),
        listStateAttachments: vi
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValue([attached, attached]),
        stateConsumers: vi
          .fn()
          .mockResolvedValueOnce([hookHolder])
          .mockResolvedValue([hookHolder, hookHolder, hookHolder]),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    const cells = (): (string | null)[] =>
      within(row)
        .getAllByRole('cell')
        .slice(1, 7)
        .map((cell) => cell.textContent);
    await waitFor(() => {
      expect(cells()).toEqual(['personthread', 'You', 'Private', '4', '0', '1']);
    });
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(cells()).toEqual(['team', 'You', 'Private', '41', '2', '3']);
    });
  });

  it('renders every column, with person as a primary badge and the lazy consumers count', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()]),
    });

    const row = await screen.findByTestId('state-row-profile');
    expect(within(row).getByText('person')).toBeInTheDocument();
    expect(within(row).getByText('thread')).toBeInTheDocument();
    // The lazy records cell resolves to its stats count (4).
    expect(await within(row).findByText('4')).toBeInTheDocument();
    // The lazy consumers cell resolves to its bound count (1).
    expect(await within(row).findByText('1')).toBeInTheDocument();
  });

  it('the lazy Templates cell renders the attachments count', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()]),
    });
    const row = await screen.findByTestId('state-row-profile');
    expect(screen.getByRole('columnheader', { name: 'Templates' })).toBeInTheDocument();
    // The stub attaches two templates; the cell resolves to that count.
    expect(await within(row).findByText('2')).toBeInTheDocument();
  });

  it('the Templates cell shows a skeleton while the attachments read is pending', async () => {
    let resolveAttachments!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveAttachments = resolve;
    });
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()], {
        listStateAttachments: vi.fn().mockReturnValue(pending),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    // The records/consumers cells have settled; the only skeleton left is Templates.
    await within(row).findByText('1');
    expect(row.querySelector('.tai-skeleton')).not.toBeNull();
    resolveAttachments([]);
  });

  it('a failing attachments read degrades the Templates cell to — with the error on title', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()], {
        listStateAttachments: vi.fn().mockRejectedValue(new Error('attachments down')),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    expect(await within(row).findByTitle('attachments down')).toHaveTextContent('—');
  });

  it('a failing consumers read degrades that cell to — with the error on title', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()], {
        stateConsumers: vi.fn().mockRejectedValue(new Error('consumers down')),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    const dash = await within(row).findByTitle('consumers down');
    expect(dash).toHaveTextContent('—');
  });

  it('selecting a row navigates to ?state=', async () => {
    const user = userEvent.setup({ delay: null });
    const { navigate } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()]),
      },
    );
    await user.click(await screen.findByRole('link', { name: 'Open state profile' }));
    expect(navigate).toHaveBeenCalledWith('states', { state: 'profile' });
  });

  it('the empty state offers Declare state', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([]),
    });
    expect(await screen.findByText('No states declared')).toBeInTheDocument();
  });

  it('a list error renders loudly and retries', async () => {
    const listStates = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([stateRow()]);
    const user = userEvent.setup({ delay: null });
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: {
        listStates,
        getStateStats: vi.fn().mockResolvedValue({ records: 4 }),
        listStateAttachments: vi.fn().mockResolvedValue([]),
        stateConsumers: vi.fn().mockResolvedValue([]),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('state-row-profile')).toBeInTheDocument();
  });

  it('Upload rejects a document with no kind (loud alert)', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn();
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putState }),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    const file = new File([JSON.stringify({ name: 'x', schema: {} })], 'x.json', {
      type: 'application/json',
    });
    await user.upload(input, file);
    expect(
      await screen.findByText('This file has no `kind` — expected state or state-template.'),
    ).toBeInTheDocument();
    expect(putState).not.toHaveBeenCalled();
  });

  it('a state upload that conflicts surfaces the error (no replace door for a declaration)', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi
      .fn()
      .mockRejectedValue(new ApiError('state has records; cannot change a declared field', 409));
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putState }),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    const doc = {
      kind: 'state',
      name: 'profile',
      schema: { type: 'object' },
      subject_kinds: ['person'],
      default_subject_kind: 'person',
    };
    const file = new File([JSON.stringify(doc)], 'profile.json', { type: 'application/json' });
    await user.upload(input, file);

    // No Replace prompt: the declaration PUT has no replace flag, so the 409 is loud.
    expect(
      await screen.findByText('state has records; cannot change a declared field'),
    ).toBeInTheDocument();
    expect(putState).toHaveBeenCalledTimes(1);
  });

  it('a state-template upload prompts Replace on a 409 and retries with replace=true, reporting what its migration rewrote', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockRejectedValueOnce(narrows())
      .mockResolvedValueOnce({ kind: 'state-template', name: 'notes', version: 3, migrated: 2 });
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putStateTemplate }),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    const file = new File(
      [JSON.stringify({ kind: 'state-template', name: 'notes', schema: {} })],
      'notes.json',
      { type: 'application/json' },
    );
    await user.upload(input, file);

    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalledTimes(2);
    });
    // The second call carried the replace flag.
    expect(putStateTemplate.mock.calls[1]?.[2]).toBe(true);

    fireEvent.change(await screen.findByLabelText('Migration program'), {
      target: { value: 'del(.draft)' },
    });
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Replace template' }));
    expect(
      await screen.findByText('Template saved as version 3. 2 records rewritten.'),
    ).toBeInTheDocument();
  });

  it('Upload says it takes a template .jq file and sends it with the document', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockResolvedValue({ kind: 'state-template', name: 'notes' });
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putStateTemplate }),
      },
    );
    await screen.findByTestId('state-row-profile');
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveAccessibleDescription(
      "Upload takes a .json state or state-template document; select a template's .jq file with it to upload both.",
    );
    const document = { kind: 'state-template', name: 'notes', schema: {} };
    await user.upload(fileInput(container), [
      new File(['def notes_count: length;\n'], 'notes.jq'),
      new File([JSON.stringify(document)], 'notes.json', { type: 'application/json' }),
    ]);
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalledWith(
        'notes',
        { document, jq: 'def notes_count: length;\n' },
        false,
      );
    });
  });

  it('Upload routes a state-template document to putStateTemplate', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockResolvedValue({ kind: 'state-template', name: 'notes' });
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putStateTemplate }),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    const file = new File(
      [JSON.stringify({ kind: 'state-template', name: 'notes', schema: {} })],
      'notes.json',
      {
        type: 'application/json',
      },
    );
    await user.upload(input, file);
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalled();
    });
    expect(putStateTemplate.mock.calls[0]?.[0]).toBe('notes');
  });

  it('the consumers count includes the holders a count row stands for', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()], {
        stateConsumers: vi.fn().mockResolvedValue([
          {
            kind: 'preset',
            tag: 'presets',
            name: 'presets',
            locator: { count: 4 },
            summary: 'preset: 4 you may not read',
            owned_kind: null,
          },
          hookHolder,
        ]),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    expect(await within(row).findByText('5')).toBeInTheDocument();
  });

  it('the master pane is compact when a state is open (numeric/time columns dropped)', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected="profile" />, {
      client: listClient([stateRow()]),
    });
    const row = await screen.findByTestId('state-row-profile');
    expect(within(row).getByText('person')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Updated' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Records' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Templates' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Consumers' })).toBeNull();
  });

  it('a failing records read degrades that cell to — with the error on title', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()], {
        getStateStats: vi.fn().mockRejectedValue(new Error('stats down')),
      }),
    });
    const row = await screen.findByTestId('state-row-profile');
    expect(await within(row).findByTitle('stats down')).toHaveTextContent('—');
  });

  it('formats the Updated cell, falling back for a null or unparseable value', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([
        stateRow({ name: 'never', updated_at: null }),
        stateRow({ name: 'bad', updated_at: 'not-a-date' }),
      ]),
    });
    const never = await screen.findByTestId('state-row-never');
    expect(within(never).getByText('—')).toBeInTheDocument();
    const bad = await screen.findByTestId('state-row-bad');
    expect(within(bad).getByText('not-a-date')).toBeInTheDocument();
  });

  it('Declare state opens the create dialog and navigates on success', async () => {
    const user = userEvent.setup({ delay: null });
    const putState = vi.fn().mockResolvedValue({ name: 'newone', attachments: [] });
    const { navigate } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putState }),
      },
    );
    await screen.findByTestId('state-row-profile');
    await user.click(screen.getByRole('button', { name: 'Declare state' }));
    await user.type(await screen.findByLabelText('Name'), 'newone');
    await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
    await user.click(screen.getByRole('button', { name: 'Declare' }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('states', { state: 'newone' });
    });
  });

  it.each([
    { now: 'no dialog is open', reopen: false },
    { now: 'another declare is open', reopen: true },
  ])(
    'a declare answered after its Cancel lists the state and moves nowhere while $now',
    async ({ reopen }) => {
      const user = userEvent.setup({ delay: null });
      let land: () => void = () => undefined;
      const putState = vi.fn().mockReturnValue(
        new Promise((resolve) => {
          land = () => {
            resolve({ name: 'newone', attachments: [] });
          };
        }),
      );
      const { navigate } = renderWithFullAccess(
        <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
        {
          client: listClient([], {
            listStates: vi
              .fn()
              // The page's read, then the dialog's; the state is listed once it is declared.
              .mockResolvedValueOnce([stateRow()])
              .mockResolvedValueOnce([stateRow()])
              .mockResolvedValue([stateRow(), stateRow({ name: 'newone' })]),
            putState,
          }),
        },
      );
      await screen.findByTestId('state-row-profile');
      await user.click(screen.getByRole('button', { name: 'Declare state' }));
      await user.type(await screen.findByLabelText('Name'), 'newone');
      await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
      await user.click(screen.getByRole('button', { name: 'Declare' }));
      await waitFor(() => {
        expect(putState).toHaveBeenCalledOnce();
      });
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      if (reopen) {
        await clickWhenInteractable(user, screen.getByRole('button', { name: 'Declare state' }));
        await user.type(await screen.findByLabelText('Name'), 'second');
      }

      await act(async () => {
        land();
        await screen.findByTestId('state-row-newone');
      });
      expect(navigate).not.toHaveBeenCalled();
      if (reopen) expect(screen.getByLabelText('Name')).toHaveValue('second');
      else expect(screen.queryByRole('dialog')).toBeNull();
    },
  );

  it('the empty state opens the create dialog', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([]),
    });
    await user.click(await screen.findByText('No states declared'));
    // The empty-state action button is present and opens the dialog.
    const [firstBtn] = screen.getAllByRole('button', { name: 'Declare state' });
    if (firstBtn === undefined) throw new Error('no Declare state button');
    await user.click(firstBtn);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('Upload rejects a file that is not JSON', async () => {
    const user = userEvent.setup({ delay: null });
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()]),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    await user.upload(input, new File(['not json'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByText(/not valid JSON/)).toBeInTheDocument();
  });

  it('a failed template Replace renders its error in the dialog', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockRejectedValueOnce(new Error('replace denied'));
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()], { putStateTemplate }),
      },
    );
    await screen.findByTestId('state-row-profile');
    const input = fileInput(container);
    const doc = { kind: 'state-template', name: 'notes', schema: {} };
    await user.upload(
      input,
      new File([JSON.stringify(doc)], 'notes.json', { type: 'application/json' }),
    );
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    expect(await screen.findByText('replace denied')).toBeInTheDocument();
  });
});

describe('StatesList ownership', () => {
  const rows = [
    stateRow(),
    stateRow({ name: 'team-log', ...sharedByAnother }),
    stateRow({ name: 'held', ...sharedByAnother, shared_with: '*', enabled: false }),
  ];

  async function ownership(name: string): Promise<(string | null)[]> {
    const row = await screen.findByTestId(`state-row-${name}`);
    return within(row)
      .getAllByRole('cell')
      .slice(2, 4)
      .map((cell) => cell.textContent);
  }

  it.each([
    ['the whole table', undefined],
    ['the table beside an open state', 'profile'],
  ])('says whose each state is and whom it is shared with, on %s', async (_what, selected) => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={selected} />, {
      client: listClient(rows),
    });
    expect(await screen.findByRole('columnheader', { name: 'Owner' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Visibility' })).toBeInTheDocument();
    await waitFor(async () => {
      expect(await ownership('profile')).toEqual(['You', 'Private']);
    });
    expect(await ownership('team-log')).toEqual(['Bob', 'Shared with 1']);
    expect(await ownership('held')).toEqual(['Bob', 'SharedDisabled']);
  });
});

describe('StatesList access', () => {
  it.each([
    ['a state', apiRoutes.put_api_states_name],
    ['a template', apiRoutes.put_api_state_templates_name],
  ])('offers Upload to a caller who may write only %s', async (_what, route) => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([stateRow()]),
      projection: grantedProjection(route),
    });
    expect(await screen.findByRole('button', { name: 'Upload' })).toBeInTheDocument();
  });

  it('draws no Upload, hint or file input for a caller who may write neither', async () => {
    const { container } = renderWithFullAccess(
      <StatesList writeEnds={unheldLineEnds} selected={undefined} />,
      {
        client: listClient([stateRow()]),
        projection: grantedProjection(apiRoutes.get_api_states),
      },
    );
    await screen.findByTestId('state-row-profile');
    expect(screen.queryByRole('button', { name: 'Upload' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Upload takes/)).not.toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  const DECLARE_NOTE = 'Declaring a state is outside your access.';
  const DECLARE_INVITATION = 'Declare a state to give every door one document per subject.';

  it('offers Declare state, in the header and the empty state, to a caller who may write one', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([]),
      projection: grantedProjection(apiRoutes.put_api_states_name),
    });
    await screen.findByText('No states declared');
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Declare state' })).toHaveLength(2);
    });
    expect(screen.getByText(DECLARE_INVITATION)).toBeInTheDocument();
    expect(screen.queryByText(DECLARE_NOTE)).not.toBeInTheDocument();
  });

  it('says declaring is outside the access of a caller who may write only a template', async () => {
    renderWithFullAccess(<StatesList writeEnds={unheldLineEnds} selected={undefined} />, {
      client: listClient([]),
      projection: grantedProjection(apiRoutes.put_api_state_templates_name),
    });
    expect(await screen.findByRole('button', { name: 'Upload' })).toBeInTheDocument();
    expect(await screen.findByText('No states declared')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Declare state' })).not.toBeInTheDocument();
    expect(screen.queryByText(DECLARE_INVITATION)).not.toBeInTheDocument();
    expect(screen.getByText(DECLARE_NOTE)).toBeInTheDocument();
  });
});
