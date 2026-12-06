/**
 * The agent editor page: its sections in order behind the section nav, the new agent's
 * prefill from the route's defaults, each section's controls, the save and its refusals,
 * the conflict's Reload, and the dirty guard on leave.
 */
import {
  type AgentTemplateBody,
  type AgentTemplateVersion,
  ApiConflictError,
  ApiError,
} from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AgentsPage } from './agents';
import { DEFAULT_TOOLS_LINE } from './AgentToolsSection';
import {
  DEFAULT_AGENT_FILE,
  defaults,
  kind,
  renderWithProviders,
  sandbox,
  stubClient,
  template,
} from './test-utils';

const SECTION_ORDER = [
  'Identity',
  'Instructions',
  'Environment',
  'Skills',
  'Tools',
  'Network',
  'Sessions',
];

/** One version of the template's history, as `GET /api/agents/{name}/versions` lists it. */
function version(number: number, isCurrent: boolean): AgentTemplateVersion {
  return {
    version: number,
    body: {
      kind: 'claude-code',
      instructions: 'Write the notes.',
      skills: [],
      tools: null,
      network: null,
      keep_running: false,
      kind_settings: {},
    },
    is_current: isCurrent,
    created_at: '2026-01-02T00:00:00Z',
    tags: [],
  };
}

async function pickOption(label: string, option: string, scope: HTMLElement = document.body) {
  const user = userEvent.setup();
  await user.click(within(scope).getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('the new agent editor', () => {
  it('draws the sections in order behind the section nav, Kind settings absent for an empty schema', async () => {
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient());
    expect(await screen.findByRole('heading', { level: 1, name: 'New agent' })).toBeInTheDocument();
    const nav = await screen.findByRole('navigation', { name: 'Agent sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(SECTION_ORDER);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      SECTION_ORDER,
    );
  });

  it("prefills Instructions with the route's default agent file and Tools with the default", async () => {
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient());
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      DEFAULT_AGENT_FILE,
    );
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove tool docs_search' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as v1' })).toBeInTheDocument();
  });

  it('names each kind by its description in the kind select', async () => {
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient());
    await userEvent.setup().click(await screen.findByRole('combobox', { name: 'Kind' }));
    expect(
      screen.getByRole('option', { name: 'claude-code — A coding agent.' }),
    ).toBeInTheDocument();
  });

  it('saves version 1 with no tools and no network left as they read, then opens its page', async () => {
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name, version: 1 })),
    );
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ createAgent }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('agents', { agent: 'planner' }, { replace: true });
    });
    expect(createAgent).toHaveBeenCalledWith('planner', {
      kind: 'claude-code',
      instructions: DEFAULT_AGENT_FILE,
      environment: { image: null, packages: null },
      skills: [],
      tools: null,
      network: null,
      keep_running: false,
      kind_settings: {},
    });
    // The save cleared the dirty guard, so the move asked nothing.
    expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull();
  });

  it('a changed tool list pins the tools, and a typed pattern is kept as typed', async () => {
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient({ createAgent }));
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.type(screen.getByRole('textbox', { name: 'Add a pattern' }), 'notes_*{Enter}');
    expect(screen.queryByText(DEFAULT_TOOLS_LINE)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent).toHaveBeenCalledTimes(1);
    });
    expect(createAgent.mock.calls[0]?.[1]).toMatchObject({ tools: ['docs_search', 'notes_*'] });
  });

  it('shows the image field only for a kind that allows a custom image', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listAgentKinds: () =>
          Promise.resolve({
            items: [
              kind(),
              kind({
                name: 'imaged',
                description: 'Brings its image.',
                capabilities: { custom_image: true, images: false, structured_output: false },
              }),
            ],
            total: 2,
          }),
      }),
    );
    await screen.findByRole('textbox', { name: 'Agent file' });
    expect(screen.queryByRole('textbox', { name: 'Image' })).toBeNull();
    await pickOption('Kind', 'imaged — Brings its image.');
    expect(screen.getByRole('textbox', { name: 'Image' })).toHaveAccessibleDescription(
      "Replaces the kind's base image",
    );
  });

  it('shows Kind settings, in the nav and the form, for a kind whose schema has settings', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        listAgentKinds: () =>
          Promise.resolve({
            items: [
              kind({
                kind_settings_schema: {
                  type: 'object',
                  properties: { model: { type: 'string', title: 'Model' } },
                },
              }),
            ],
            total: 1,
          }),
      }),
    );
    await screen.findByRole('textbox', { name: 'Agent file' });
    await pickOption('Kind', 'claude-code — A coding agent.');
    const nav = screen.getByRole('navigation', { name: 'Agent sections' });
    expect(within(nav).getByRole('link', { name: 'Kind settings' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Kind settings' })).toBeInTheDocument();
  });

  it('offers Not set, then the tiers up to the ceiling, the ceiling marked', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ getSandbox: () => Promise.resolve(sandbox('internal')) }),
    );
    await screen.findByRole('textbox', { name: 'Agent file' });
    const network = await screen.findByRole('combobox', { name: 'Network' });
    await waitFor(() => {
      expect(network).toBeEnabled();
    });
    expect(network).toHaveTextContent('Not set');
    expect(network).toHaveAccessibleDescription(
      "The opener's reach: the deployment ceiling, or platform tools only for a person so set",
    );
    await userEvent.setup().click(network);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Not set',
      'none',
      'internal (deployment ceiling)',
    ]);
  });

  it('adds a stored file as a skill chip named by its last segment, and removes it', async () => {
    const createAgent = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent,
        listStorageResources: () =>
          Promise.resolve({
            resources: [
              {
                id: 'skills/review.md',
                owner: 'u-test',
                visibility: 'private',
                shared_with: null,
                enabled: true,
                runs_as: null,
                runs_as_fingerprint: null,
                transferred_at: null,
                transferred_by: null,
              },
            ],
          }),
      }),
    );
    const user = userEvent.setup();
    expect(await screen.findByText('No skills. Add files from your storage.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Add a file' })).toBeEnabled();
    });
    await pickOption('Add a file', 'skills/review.md');
    expect(
      within(screen.getByRole('list', { name: 'Skills' })).getByRole('listitem'),
    ).toHaveTextContent('skills/review.md');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent.mock.calls[0]?.[1]).toMatchObject({
        skills: [{ name: 'review.md', source: 'skills/review.md' }],
      });
    });
  });

  it("shows a refusal naming a field under that field, with the server's text", async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () => Promise.reject(new ApiError('unknown tool notes_*', 400)),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const tools = await screen.findByRole('group', { name: 'Tools' });
    await waitFor(() => {
      expect(tools).toHaveAccessibleDescription('unknown tool notes_*');
    });
  });

  it('a conflict shows the server text under the footer with Reload', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () => Promise.reject(new ApiConflictError('agent planner already exists')),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('agent planner already exists');
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads "Saving…" while the save is in flight', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ createAgent: () => new Promise(() => undefined) }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  it('asks before Cancel discards unsaved edits', async () => {
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient(),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByRole('dialog', { name: 'Discard unsaved changes?' }),
    ).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('walls the editor on a failed defaults read, with Retry', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ getAgentDefaults: () => Promise.reject(new Error('defaults down')) }),
    );
    expect(
      await screen.findByText('The agent defaults could not be read: defaults down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('the editor of an existing agent', () => {
  it('opens on the active version and saves as the version after the newest', async () => {
    const saveAgentVersion = vi.fn((name: string) =>
      Promise.resolve(template({ name, version: 4 })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(template({ name, version: 2, tools: ['notes_write'], network: 'none' })),
        listAgentVersions: () =>
          Promise.resolve([version(3, false), { ...version(2, true), tags: ['stable'] }]),
        saveAgentVersion,
      }),
    );
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('readonly');
    // A template that pins its tools shows them, without the default line.
    expect(screen.queryByText(DEFAULT_TOOLS_LINE)).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save as v4' }));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ tools: ['notes_write'], network: 'none' }),
      );
    });
  });

  it('lists the versions newest first with their tags, and rolls back behind a confirm', async () => {
    const rollbackAgent = vi.fn(() => Promise.resolve(template({ version: 1 })));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        listAgentVersions: () =>
          Promise.resolve([{ ...version(1, false), tags: ['first'] }, version(2, true)]),
        rollbackAgent,
      }),
    );
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('agent-version');
    expect(rows.map((row) => row.dataset.version)).toEqual(['2', '1']);
    const [newest, oldest] = rows;
    if (newest === undefined || oldest === undefined) throw new Error('two version rows');
    expect(within(newest).getByText('Active')).toBeInTheDocument();
    expect(within(oldest).getByText('first')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Roll back to v1…' }));
    const confirm = screen.getByRole('dialog', { name: 'Roll back writer to v1?' });
    await user.click(within(confirm).getByRole('button', { name: 'Roll back' }));
    await waitFor(() => {
      expect(rollbackAgent).toHaveBeenCalledWith('writer', 1);
    });
  });

  it('shows its sharing and shares with everyone through the share dialog', async () => {
    const shareAgent = vi.fn(() =>
      Promise.resolve({ name: 'writer', visibility: 'shared' as const, shared_with: '*' as const }),
    );
    renderWithProviders(<AgentsPage search={{ agent: 'writer' }} />, stubClient({ shareAgent }));
    const user = userEvent.setup();
    expect(await screen.findByTestId('agent-sharing')).toHaveTextContent('Private');
    await user.click(screen.getByRole('button', { name: 'Share…' }));
    const dialog = screen.getByRole('dialog', { name: 'Share writer' });
    expect(dialog).toHaveAccessibleDescription(
      'People you share with can open their own sessions from this agent. Your sessions, files and connections are never shared.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareAgent).toHaveBeenCalledWith('writer', '*');
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Share writer' })).toBeNull();
    });
  });

  it("delete: the confirm shows the server's refusal with open sessions", async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        deleteAgent: () => Promise.reject(new ApiConflictError('agent writer has 2 open sessions')),
      }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete writer?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete agent' }));
    expect(
      await within(confirm).findByText('agent writer has 2 open sessions'),
    ).toBeInTheDocument();
  });

  it('delete: a delete that lands returns to the explorer', async () => {
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ deleteAgent: () => Promise.resolve({ name: 'writer' }) }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('agents', {}, { replace: true });
    });
  });

  it('walls the editor on a failed template read, with Retry', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'ghost' }} />,
      stubClient({
        getAgent: () => Promise.reject(new ApiError('agent ghost does not exist', 404)),
      }),
    );
    expect(await screen.findByText('agent ghost does not exist')).toBeInTheDocument();
  });

  it('prefills nothing from the defaults where the template stores its own instructions', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgentDefaults: () => Promise.resolve(defaults({ instructions: 'unused' })) }),
    );
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
  });
});
