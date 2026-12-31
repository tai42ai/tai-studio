/**
 * The agent editor page: its sections in order behind the section nav, the new agent's
 * prefill from the route's defaults, each section's controls, the save and its refusals,
 * the conflict's Reload, and the dirty guard on leave.
 */
import {
  type AgentTemplate,
  type AgentTemplateBody,
  type AgentTemplateCreate,
  type AgentTemplateVersion,
  ApiConflictError,
  ApiError,
  type MeProjection,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, heldWrite, refocusWindow, settleReads } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AgentsPage } from './agents';
import { DEFAULT_TOOLS_LINE } from './AgentToolsSection';
import {
  DEFAULT_AGENT_FILE,
  defaults,
  fullProjection,
  kind,
  renderWithProviders,
  SANDBOX_PROFILE,
  scopedProjection,
  stubClient,
  template,
} from './test-utils';

const SECTION_ORDER = [
  'Identity',
  'Instructions',
  'Environment',
  'Skills',
  'Tools',
  'Sandbox profile',
  'Sessions',
  'Kind folders',
];

/** One version of the template's history, as `GET /api/agents/{name}/versions` lists it. */
function version(number: number, isCurrent: boolean): AgentTemplateVersion {
  return {
    version: number,
    body: {
      kind: 'claude-code',
      instructions: 'Write the notes.',
      skills: [],
      kind_folders: [],
      tools: null,
      retry: 'never_reached',
      sandbox_profile: null,
      keep_running: false,
      retention_seconds: null,
      kind_settings: {},
    },
    is_current: isCurrent,
    created_at: '2026-01-02T00:00:00Z',
    tags: [],
  };
}

/** The Save button once it is enabled: it waits for the installed kinds. */
async function enabledSave(name: string): Promise<HTMLElement> {
  const save = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(save).toBeEnabled();
  });
  return save;
}

async function pickOption(label: string, option: string, scope: HTMLElement = document.body) {
  const user = userEvent.setup();
  await user.click(within(scope).getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** The session as the owner of the templates the stub serves. */
const asOwner = { projection: fullProjection() };

/** The Sessions field for how long an ended session is kept. */
const RETENTION = 'Keep an ended session for (seconds)';

/** The block above the editor that says a failed re-read. */
const REFRESH_NOTICE = /^Could not refresh writer: /;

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
    // The picked kind's schema declares no setting, so no Kind settings section joins them.
    await pickOption('Kind', 'claude-code — A coding agent.');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(SECTION_ORDER);
    expect(screen.queryByRole('heading', { level: 2, name: 'Kind settings' })).toBeNull();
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

  it('saves version 1 with no tools and no sandbox profile left as they read, then opens its page', async () => {
    const createAgent = vi.fn(({ name }: AgentTemplateCreate) =>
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
    expect(createAgent).toHaveBeenCalledWith({
      name: 'planner',
      kind: 'claude-code',
      instructions: DEFAULT_AGENT_FILE,
      environment: { image: null, packages: null },
      skills: [],
      kind_folders: [],
      tools: null,
      sandbox_profile: null,
      keep_running: false,
      retention_seconds: null,
      kind_settings: {},
    });
    // The save cleared the dirty guard, so the move asked nothing.
    expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull();
  });

  it('a changed tool list pins the tools, and a typed pattern is kept as typed', async () => {
    const createAgent = vi.fn(({ name }: AgentTemplateCreate) =>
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
    expect(createAgent.mock.calls[0]?.[0]).toMatchObject({ tools: ['docs_search', 'notes_*'] });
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
    // Kind settings joins the sections right after Kind folders.
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([...SECTION_ORDER, 'Kind settings']);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      ...SECTION_ORDER,
      'Kind settings',
    ]);
  });

  it('picks the deployment default first, and saves the sandbox profile chosen in its place', async () => {
    const createAgent = vi.fn(({ name }: AgentTemplateCreate) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient({ createAgent }));
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    const profile = screen.getByRole('combobox', { name: 'Sandbox profile' });
    await waitFor(() => {
      expect(profile).toBeEnabled();
    });
    expect(profile).toHaveTextContent('Deployment default');
    expect(profile).toHaveAccessibleDescription(
      'Sessions from this agent run in a sandbox with these limits.',
    );
    await pickOption('Sandbox profile', 'small — internal · 2 cpu · 512 MiB · idle 600 s');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent).toHaveBeenCalledWith(
        expect.objectContaining({ sandbox_profile: 'small' }),
      );
    });
  });

  it("shows a refusal naming a field under that field, with the server's text", async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiError('unknown tool notes_*', 400, undefined, undefined, {
              error: 'unknown tool notes_*',
              field: 'tools',
            }),
          ),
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

  it('a refusal naming environment shows under the Environment section and moves focus into it', async () => {
    const reach =
      'your environment reach is the base image only; packages or an image are not yours to set';
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiError(reach, 400, undefined, undefined, { error: reach, field: 'environment' }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const section = screen.getByRole('region', { name: 'Environment' });
    const environment = await within(section).findByRole('group', { name: 'Environment' });
    await waitFor(() => {
      expect(environment).toHaveAccessibleDescription(reach);
    });
    expect(within(section).getByRole('alert')).toHaveTextContent(reach);
    expect(within(section).getByRole('textbox', { name: 'apt' })).toHaveFocus();
  });

  it('a name that exists shows the server text under Name, focused, with no Reload', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiConflictError('agent planner already exists', {
              error: 'agent planner already exists',
              field: 'name',
            }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const name = screen.getByRole('textbox', { name: 'Name' });
    await waitFor(() => {
      expect(name).toHaveAccessibleDescription('agent planner already exists');
    });
    expect(name).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    // The focus moves once per refused save: typing elsewhere keeps the focus there.
    const agentFile = screen.getByRole('textbox', { name: 'Agent file' });
    await user.type(agentFile, ' More.');
    expect(agentFile).toHaveFocus();
  });

  it('a refusal naming Kind moves focus to the kind select', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiError('kind claude-code is not registered', 400, undefined, undefined, {
              error: 'kind claude-code is not registered',
              field: 'kind',
            }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    const kindSelect = screen.getByRole('combobox', { name: 'Kind' });
    await waitFor(() => {
      expect(kindSelect).toHaveAccessibleDescription('kind claude-code is not registered');
    });
    expect(kindSelect).toHaveFocus();
  });

  it('a refusal naming Tools marks the add-tool select invalid and moves focus to it', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiError('unknown tool notes_*', 400, undefined, undefined, {
              error: 'unknown tool notes_*',
              field: 'tools',
            }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Tools' })).toHaveAccessibleDescription(
        'unknown tool notes_*',
      );
    });
    const addTool = screen.getByRole('combobox', { name: 'Add a tool' });
    expect(addTool).toHaveAttribute('aria-invalid', 'true');
    expect(addTool).toHaveFocus();
  });

  it('a body-validation 422 naming tools shows its text under Tools, the add-tool select focused', async () => {
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({
        createAgent: () =>
          Promise.reject(
            new ApiError('invalid request body', 422, undefined, undefined, {
              error: 'invalid request body',
              fields: [{ loc: ['tools'], type: 'value_error' }],
            }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Tools' })).toHaveAccessibleDescription(
        'invalid request body',
      );
    });
    expect(screen.getByRole('combobox', { name: 'Add a tool' })).toHaveFocus();
  });

  it('a refusal naming Kind settings marks the first settings control invalid and moves focus to it', async () => {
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
        createAgent: () =>
          Promise.reject(
            new ApiError('kind_settings: model is required', 400, undefined, undefined, {
              error: 'kind_settings: model is required',
              field: 'kind_settings',
            }),
          ),
      }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Kind settings' })).toHaveAccessibleDescription(
        'kind_settings: model is required',
      );
    });
    const model = screen.getByRole('textbox', { name: 'Model' });
    expect(model).toHaveAttribute('aria-invalid', 'true');
    expect(model).toHaveFocus();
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
    expect(await screen.findByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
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
      await screen.findByText('The agent defaults could not be loaded: defaults down'),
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
          Promise.resolve(
            template({ name, version: 2, tools: ['notes_write'], sandbox_profile: 'small' }),
          ),
        listAgentVersions: () =>
          Promise.resolve([version(3, false), { ...version(2, true), tags: ['stable'] }]),
        saveAgentVersion,
      }),
      asOwner,
    );
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('readonly');
    // A template that pins its tools shows them, without the default line.
    expect(screen.queryByText(DEFAULT_TOOLS_LINE)).toBeNull();
    await userEvent.setup().click(await enabledSave('Save as v4'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ tools: ['notes_write'], sandbox_profile: 'small' }),
      );
    });
  });

  it('saves what the Instructions, Environment, Sessions and Kind settings controls set', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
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
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const instructions = await screen.findByRole('textbox', { name: 'Agent file' });
    await user.clear(instructions);
    await user.type(instructions, 'Draft the release notes.');
    await user.type(screen.getByRole('textbox', { name: 'apt' }), 'git{Enter}');
    await user.type(screen.getByRole('textbox', { name: 'pip' }), 'httpx{Enter}');
    await user.type(screen.getByRole('textbox', { name: 'npm' }), 'prettier{Enter}');
    await user.click(
      screen.getByRole('checkbox', { name: 'Keep running between turns by default' }),
    );
    await user.type(screen.getByRole('spinbutton', { name: RETENTION }), '600');
    await user.type(await screen.findByRole('textbox', { name: 'Model' }), 'large');
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    expect(saveAgentVersion.mock.calls[0]?.[1]).toMatchObject({
      instructions: 'Draft the release notes.',
      environment: { image: null, packages: { apt: ['git'], pip: ['httpx'], npm: ['prettier'] } },
      keep_running: true,
      retention_seconds: 600,
      kind_settings: { model: 'large' },
    });
  });

  it('opens on the stored retry choice, keeps it through a save that leaves it, and saves the one picked', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name, retry: 'never' })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, retry: 'never' })),
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    expect(await screen.findByRole('radio', { name: 'Never' })).toBeChecked();
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    expect(saveAgentVersion.mock.calls[0]?.[1].retry).toBe('never');

    await user.click(
      await screen.findByRole('radio', { name: 'Also after the tool returned a failure' }),
    );
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(2);
    });
    expect(saveAgentVersion.mock.calls[1]?.[1].retry).toBe('returned_failure');
  });

  it('opens on the stored retention, keeps it through a save that leaves it, and saves none once cleared', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name, retention_seconds: 600 })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, retention_seconds: 600 })),
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const retention = await screen.findByRole('spinbutton', { name: RETENTION });
    expect(retention).toHaveValue(600);
    expect(retention).toHaveAccessibleDescription(
      "Blank uses the deployment's retention. After that time an ended session is removed.",
    );
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    expect(saveAgentVersion.mock.calls[0]?.[1].retention_seconds).toBe(600);

    await user.clear(await screen.findByRole('spinbutton', { name: RETENTION }));
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(2);
    });
    expect(saveAgentVersion.mock.calls[1]?.[1].retention_seconds).toBeNull();
  });

  it('saves nothing while the retention is no number, and says so at its field', async () => {
    const saveAgentVersion = vi.fn();
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, retention_seconds: 600 })),
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const retention = await screen.findByRole('spinbutton', { name: RETENTION });
    const save = await enabledSave('Save as v3');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(retention, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(retention, { target: { value: '' } });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(retention);
    await user.keyboard('{Enter}');
    expect(retention).toHaveAccessibleDescription(/Enter a number$/);
    await user.click(save);
    expect(saveAgentVersion).not.toHaveBeenCalled();
  });

  it('a refusal naming retention_seconds shows under its field and moves focus to it', async () => {
    const refused = 'retention_seconds: must be a positive number';
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        saveAgentVersion: () =>
          Promise.reject(
            new ApiError(refused, 400, undefined, undefined, {
              error: refused,
              field: 'retention_seconds',
            }),
          ),
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    const error = await screen.findByText(refused);
    const retention = screen.getByRole('spinbutton', { name: RETENTION });
    expect(error.closest('.tai-field')).toContainElement(retention);
    expect(retention).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => {
      expect(retention).toHaveFocus();
    });
  });

  it('saves nothing, by Save or by the form, while a kind setting holds a refused attachment link', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        listAgentKinds: () =>
          Promise.resolve({
            items: [
              kind({
                kind_settings_schema: {
                  type: 'object',
                  properties: {
                    files: { type: 'array', title: 'Files', items: { 'x-tai42-attachment': true } },
                  },
                },
              }),
            ],
            total: 1,
          }),
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const save = await enabledSave('Save as v3');
    const entry = await screen.findByRole('textbox', { name: 'Image URL or stored file' });
    await user.type(entry, 'ftp://example.com/a.png{Enter}');
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');
    await user.click(save);
    const form = save.closest('form');
    if (form === null) throw new Error('no form');
    fireEvent.submit(form);
    expect(saveAgentVersion).not.toHaveBeenCalled();

    await user.clear(entry);
    await user.click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
  });

  it('re-saves an unchanged template with its kind folders as {name, source} and its kind settings as stored', async () => {
    const saveAgentVersion = vi.fn((name: string, _body: AgentTemplateBody) =>
      Promise.resolve(template({ name, version: 3 })),
    );
    const stored = { model: 'large', guide: 'guide', limits: { turns: 3 } };
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            template({
              name,
              kind_folders: [
                {
                  name: 'guide',
                  item: null,
                  source: 'docs/guide',
                  version: null,
                  files: ['docs/guide/a.md'],
                },
              ],
              kind_settings: stored,
            }),
          ),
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
        saveAgentVersion,
      }),
      asOwner,
    );
    expect(await screen.findByRole('textbox', { name: 'Model' })).toHaveValue('large');
    const chip = within(screen.getByRole('list', { name: 'Kind folders' })).getByRole('listitem');
    expect(chip).toHaveTextContent(/^guidedocs\/guide$/);
    await userEvent.setup().click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    const body = saveAgentVersion.mock.calls[0]?.[1];
    expect(body?.kind_folders).toEqual([{ name: 'guide', source: 'docs/guide' }]);
    // The kind's values go back as stored, the members its schema does not name included.
    expect(body?.kind_settings).toEqual(stored);
  });

  it('lists the versions newest first with their tags, and rolls back behind a confirm', async () => {
    const rolledBack = template({ version: 1, instructions: 'Write the first notes.' });
    const rollbackAgent = vi.fn(() => Promise.resolve(rolledBack));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(rollbackAgent.mock.calls.length > 0 ? rolledBack : template({ name })),
        listAgentVersions: () =>
          Promise.resolve([{ ...version(1, false), tags: ['first'] }, version(2, true)]),
        rollbackAgent,
      }),
      asOwner,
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
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the first notes.',
      );
    });
  });

  it('shows its sharing and shares with everyone through the share dialog', async () => {
    const shareAgent = vi.fn(() =>
      Promise.resolve({ name: 'writer', visibility: 'shared' as const, shared_with: '*' as const }),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ shareAgent }),
      asOwner,
    );
    const user = userEvent.setup();
    expect(await screen.findByTestId('agent-sharing')).toHaveTextContent('Private');
    await user.click(screen.getByRole('button', { name: 'Share…' }));
    const dialog = screen.getByRole('dialog', { name: 'Share writer' });
    expect(dialog).toHaveAccessibleDescription(
      'People you share with can open their own sessions from this agent. Your sessions and connections are never shared.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(shareAgent).toHaveBeenCalledWith('writer', { with: '*' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Share writer' })).toBeNull();
    });
  });

  it('unshares a shared agent through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareAgent = vi.fn().mockResolvedValue({});
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(template({ name, visibility: 'shared', shared_with: '*' })),
        unshareAgent,
      }),
      asOwner,
    );

    await user.click(await screen.findByRole('button', { name: 'Share…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share writer' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareAgent).toHaveBeenCalledExactlyOnceWith('writer');
    });
  });

  it('a share that landed and answered an error reads as shared, with Unshare beside the error', async () => {
    let landed = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            template(landed ? { name, visibility: 'shared', shared_with: '*' } : { name }),
          ),
        shareAgent: () => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        },
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share…' }));
    const dialog = screen.getByRole('dialog', { name: 'Share writer' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Unshare' })).toBeInTheDocument();
    expect(screen.getByTestId('agent-sharing')).toHaveTextContent('Shared');
  });

  it("a share cancelled then refused shows the refusal under the page's header", async () => {
    const refused = deferred<never>();
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ shareAgent: vi.fn(() => refused.promise) }),
      asOwner,
    );
    const user = userEvent.setup();
    expect(await screen.findByTestId('agent-sharing')).toHaveTextContent('Private');
    await user.click(screen.getByRole('button', { name: 'Share…' }));
    const dialog = screen.getByRole('dialog', { name: 'Share writer' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Share writer' })).toBeNull();

    refused.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share agent writer: sharing is off'),
    ).toBeInTheDocument();
  });

  it('delete: the confirm says nobody can open a session from it, and its button reads "Deleting…" in flight', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ deleteAgent: () => new Promise<never>(() => undefined) }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete writer?' });
    expect(
      within(confirm).getByText('Nobody can open a session from it afterwards.'),
    ).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete agent' }));
    expect(await within(confirm).findByRole('button', { name: 'Deleting…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it("delete: the confirm shows the server's refusal with open sessions", async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        deleteAgent: () => Promise.reject(new ApiConflictError('agent writer has 2 open sessions')),
      }),
      asOwner,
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
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('agents', {}, { replace: true });
    });
  });

  it('walls the editor on a failed template read, with Retry and no Delete', async () => {
    const getAgent = vi.fn(() => Promise.reject(new ApiError('agent ghost does not exist', 404)));
    renderWithProviders(
      <AgentsPage search={{ agent: 'ghost' }} />,
      stubClient({ getAgent }),
      asOwner,
    );
    expect(await screen.findByText('agent ghost does not exist')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    const reads = getAgent.mock.calls.length;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(getAgent.mock.calls.length).toBeGreaterThan(reads);
    });
  });

  it('a conflict shows the server text under the footer, and Reload reopens the form', async () => {
    let newer = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer ? template({ name, instructions: 'Write the new notes.' }) : template({ name }),
          ),
        saveAgentVersion: () =>
          Promise.reject(new ApiConflictError('agent writer has a newer version 3')),
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('agent writer has a newer version 3');
    newer = true;
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the new notes.',
      );
    });
  });

  it('a refusal whose field is not on screen shows under the footer', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        saveAgentVersion: () =>
          Promise.reject(
            new ApiError('model is not known', 400, undefined, undefined, {
              error: 'model is not known',
              field: 'kind_settings',
            }),
          ),
      }),
      asOwner,
    );
    await userEvent.setup().click(await enabledSave('Save as v3'));
    const alert = (await screen.findByText('model is not known')).closest('[role="alert"]');
    expect(alert?.previousElementSibling).toContainElement(
      screen.getByRole('button', { name: 'Save as v3' }),
    );
  });

  it('shows a refused sandbox profile under its select', async () => {
    const text = 'sandbox_profile wide is not yours or does not exist';
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, sandbox_profile: 'wide' })),
        saveAgentVersion: () =>
          Promise.reject(
            new ApiError(text, 400, undefined, undefined, {
              error: text,
              field: 'sandbox_profile',
            }),
          ),
      }),
      asOwner,
    );
    await userEvent.setup().click(await enabledSave('Save as v3'));
    expect(await screen.findByText(text)).toBeInTheDocument();
    const profile = screen.getByRole('combobox', { name: 'Sandbox profile' });
    expect(profile).toHaveTextContent(/^wide$/);
    expect(profile).toBeInvalid();
    expect(profile).toHaveAccessibleDescription(
      `Sessions from this agent run in a sandbox with these limits. ${text}`,
    );
  });

  it('draws a failed read of the sandbox profiles in place of the select, with Retry', async () => {
    let down = true;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        listSandboxProfiles: () =>
          down
            ? Promise.reject(new Error('profiles down'))
            : Promise.resolve({ items: [SANDBOX_PROFILE], total: 1 }),
      }),
      asOwner,
    );
    const field = await screen.findByRole('group', { name: 'Sandbox profile' });
    expect(field).toHaveTextContent('profiles down');
    down = false;
    await userEvent.setup().click(within(field).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('combobox', { name: 'Sandbox profile' })).toBeEnabled();
  });

  it('names the stored sandbox profile and keeps it on a save where the session may not list them', async () => {
    const saveAgentVersion = vi.fn((name: string) => Promise.resolve(template({ name })));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, sandbox_profile: 'small' })),
        listSandboxProfiles: () => Promise.reject(new ApiError('access denied', 403)),
        saveAgentVersion,
      }),
      asOwner,
    );
    const field = await screen.findByRole('group', { name: 'Sandbox profile' });
    expect(await within(field).findByRole('status')).toHaveTextContent('small stays set.');
    expect(within(field).queryByRole('button', { name: 'Retry' })).toBeNull();
    await userEvent.setup().click(await enabledSave('Save as v3'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ sandbox_profile: 'small' }),
      );
    });
  });

  it('holds Save while the kinds read is pending, so a stored image is never dropped', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            template({ name, environment: { image: 'registry.example/base:1', packages: null } }),
          ),
        listAgentKinds: () => new Promise(() => undefined),
      }),
      asOwner,
    );
    expect(await screen.findByRole('button', { name: 'Save as v3' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent('Loading kinds…');
  });

  it('holds Save after a failed kinds read, so a stored image is never dropped', async () => {
    const saveAgentVersion = vi.fn((name: string) => Promise.resolve(template({ name })));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            template({ name, environment: { image: 'registry.example/base:1', packages: null } }),
          ),
        listAgentKinds: () => Promise.reject(new Error('kinds down')),
        saveAgentVersion,
      }),
      asOwner,
    );
    expect(
      await screen.findByText('Agent kinds could not be loaded: kinds down'),
    ).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save as v3' });
    expect(save).toBeDisabled();
    await userEvent.setup().click(save);
    expect(saveAgentVersion).not.toHaveBeenCalled();
  });

  it('a delete that lands with unsaved edits leaves without asking', async () => {
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ deleteAgent: () => Promise.resolve({ name: 'writer' }) }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Agent file' }), ' More.');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('agents', {}, { replace: true });
    });
    expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Delete writer?' })).toBeNull();
  });

  it('offers Delete only once the template is read', async () => {
    let answer: (value: ReturnType<typeof template>) => void = () => undefined;
    const getAgent = vi.fn(
      () =>
        new Promise<ReturnType<typeof template>>((resolve) => {
          answer = resolve;
        }),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgent }),
      asOwner,
    );
    await waitFor(() => {
      expect(getAgent).toHaveBeenCalled();
    });
    expect(screen.getByTestId('agent-editor-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    answer(template());
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('prefills nothing from the defaults where the template stores its own instructions', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgentDefaults: () => Promise.resolve(defaults({ instructions: 'unused' })) }),
      asOwner,
    );
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
  });
});

describe('the editor through a re-read', () => {
  it('keeps the draft and every control through a failed background re-read of its reads, said once above the editor', async () => {
    let down = false;
    const read = <T,>(value: () => T) => {
      return (): Promise<T> =>
        down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve(value());
    };
    const getAgent = vi.fn(read(() => template()));
    const listAgentVersions = vi.fn(read(() => [version(1, false), version(2, true)]));
    const getAgentDefaults = vi.fn(read(() => defaults()));
    const listAgentKinds = vi.fn(read(() => ({ items: [kind()], total: 1 })));
    const listSandboxProfiles = vi.fn(read(() => ({ items: [SANDBOX_PROFILE], total: 1 })));
    const listStorageResources = vi.fn(read(() => ({ resources: [] })));
    const listSkills = vi.fn(read(() => []));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent,
        listAgentVersions,
        getAgentDefaults,
        listAgentKinds,
        listSandboxProfiles,
        listStorageResources,
        listSkills,
      }),
      asOwner,
    );
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Add a skill' })).toHaveTextContent(
        'No installed skills and no folders in your storage',
      );
    });
    expect(screen.getByRole('combobox', { name: 'Add a folder' })).toHaveTextContent(
      'No folders in your storage',
    );
    await userEvent.setup().type(file, ' EDITED');
    down = true;
    refocusWindow();
    for (const reader of [
      getAgent,
      listAgentVersions,
      getAgentDefaults,
      listAgentKinds,
      listSandboxProfiles,
      listStorageResources,
      listSkills,
    ]) {
      await waitFor(() => {
        expect(reader.mock.calls.length).toBeGreaterThan(1);
      });
    }
    expect(await screen.findByText(REFRESH_NOTICE)).toHaveTextContent('bad gateway');
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent(
      'claude-code — A coding agent.',
    );
    expect(screen.getByRole('combobox', { name: 'Sandbox profile' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Add a skill' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Add a folder' })).toBeInTheDocument();
    expect(screen.getAllByTestId('agent-version')).toHaveLength(2);
  });

  it('places a refusal naming Kind under its select after a failed kinds re-read', async () => {
    let kindsDown = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        listAgentKinds: () =>
          kindsDown
            ? Promise.reject(new ApiError('kinds down', 500))
            : Promise.resolve({ items: [kind()], total: 1 }),
        saveAgentVersion: () =>
          Promise.reject(
            new ApiError('kind claude-code is not registered', 400, undefined, undefined, {
              error: 'kind claude-code is not registered',
              field: 'kind',
            }),
          ),
      }),
      asOwner,
    );
    const save = await enabledSave('Save as v3');
    kindsDown = true;
    refocusWindow();
    await userEvent.setup().click(save);
    const kindSelect = screen.getByRole('combobox', { name: 'Kind' });
    await waitFor(() => {
      expect(kindSelect).toHaveAccessibleDescription('kind claude-code is not registered');
    });
    expect(screen.queryByText(/kinds down/)).toBeNull();
  });

  it('after Reload whose re-read failed, reopens the form on its last copy under the notice; Retry brings the server copy', async () => {
    let stored: 'old' | 'down' | 'new' = 'old';
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => {
          if (stored === 'down') return Promise.reject(new ApiError('bad gateway', 502));
          return Promise.resolve(
            stored === 'new'
              ? template({ name, instructions: 'Write the new notes.' })
              : template({ name }),
          );
        },
        saveAgentVersion: () =>
          Promise.reject(new ApiConflictError('agent writer has a newer version 3')),
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    const alert = await screen.findByRole('alert');
    stored = 'down';
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(REFRESH_NOTICE)).toHaveTextContent('bad gateway');
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
    stored = 'new';
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the new notes.',
      );
    });
    expect(screen.queryByText(REFRESH_NOTICE)).toBeNull();
  });

  it('after a save whose re-read failed, "Saving…" ends under the notice, and Retry offers the version after the saved one', async () => {
    let saved = false;
    let down = false;
    const read = <T,>(value: () => T) => {
      return (): Promise<T> =>
        down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve(value());
    };
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: read(() => template({ version: saved ? 3 : 2 })),
        listAgentVersions: read(() =>
          saved
            ? [version(1, false), version(2, false), version(3, true)]
            : [version(1, false), version(2, true)],
        ),
        saveAgentVersion: (name: string) => {
          saved = true;
          down = true;
          return Promise.resolve(template({ name, version: 3 }));
        },
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    expect(await screen.findByText(REFRESH_NOTICE)).toHaveTextContent('bad gateway');
    expect(screen.queryByRole('button', { name: 'Saving…' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue('Write the notes.');
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Save as v4' })).toBeEnabled();
    expect(screen.queryByText(REFRESH_NOTICE)).toBeNull();
  });

  it('a share whose re-read failed is said above the editor, the rail on its last read and the draft kept; Retry shows the share', async () => {
    let shared = false;
    let down = false;
    const shareAgent = vi.fn(() => {
      shared = true;
      down = true;
      return Promise.resolve({
        name: 'writer',
        visibility: 'shared' as const,
        shared_with: '*' as const,
      });
    });
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          down
            ? Promise.reject(new ApiError('bad gateway', 502))
            : Promise.resolve(
                template(shared ? { name, visibility: 'shared', shared_with: '*' } : { name }),
              ),
        shareAgent,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await enabledSave('Save as v3');
    await user.type(file, ' EDITED');
    expect(screen.getByTestId('agent-sharing')).toHaveTextContent('Private');
    await user.click(screen.getByRole('button', { name: 'Share…' }));
    const dialog = screen.getByRole('dialog', { name: 'Share writer' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await screen.findByText(REFRESH_NOTICE)).toHaveTextContent('bad gateway');
    expect(screen.queryByRole('dialog', { name: 'Share writer' })).toBeNull();
    expect(screen.getByTestId('agent-sharing')).toHaveTextContent('Private');
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByTestId('agent-sharing')).toHaveTextContent('Shared');
    });
    expect(screen.queryByText(REFRESH_NOTICE)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
  });

  it('a changed form holds the default it opened on through a defaults re-read that moves it, and saves no tools', async () => {
    let moved = false;
    const getAgentDefaults = vi.fn(() =>
      Promise.resolve(moved ? defaults({ tools: ['docs_search', 'web_fetch'] }) : defaults()),
    );
    const saveAgentVersion = vi.fn((name: string) =>
      Promise.resolve(template({ name, version: 3 })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgentDefaults, saveAgentVersion }),
      asOwner,
    );
    const user = userEvent.setup();
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await enabledSave('Save as v3');
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    await user.type(file, ' EDITED');
    moved = true;
    refocusWindow();
    await waitFor(() => {
      expect(getAgentDefaults.mock.calls.length).toBeGreaterThan(1);
    });
    await settleReads();
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save as v3' }));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ tools: null, instructions: 'Write the notes. EDITED' }),
      );
    });
  });

  it("a new agent's changed form holds the default it opened on through a defaults re-read that moves it", async () => {
    let moved = false;
    const getAgentDefaults = vi.fn(() =>
      Promise.resolve(moved ? defaults({ tools: ['docs_search', 'web_fetch'] }) : defaults()),
    );
    const createAgent = vi.fn(({ name }: AgentTemplateCreate) =>
      Promise.resolve(template({ name, version: 1 })),
    );
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ getAgentDefaults, createAgent }),
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await pickOption('Kind', 'claude-code — A coding agent.');
    moved = true;
    refocusWindow();
    await waitFor(() => {
      expect(getAgentDefaults.mock.calls.length).toBeGreaterThan(1);
    });
    await settleReads();
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save as v1' }));
    await waitFor(() => {
      expect(createAgent).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'planner', tools: null }),
      );
    });
  });

  it('an unchanged form follows the copy a re-read the page did not ask for brings', async () => {
    let newer = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer
              ? template({
                  name,
                  version: 3,
                  instructions: 'Write the newer notes.',
                  tools: ['docs_search'],
                })
              : template({ name }),
          ),
        listAgentVersions: () =>
          Promise.resolve(
            newer
              ? [version(1, false), version(2, false), version(3, true)]
              : [version(1, false), version(2, true)],
          ),
      }),
      asOwner,
    );
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes.',
    );
    await enabledSave('Save as v3');
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    newer = true;
    refocusWindow();
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the newer notes.',
      );
    });
    expect(screen.queryByText(DEFAULT_TOOLS_LINE)).toBeNull();
    expect(screen.getAllByTestId('agent-version')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Save as v4' })).toBeInTheDocument();
  });

  it('an unchanged form follows a newer copy to a sandbox profile out of reach, and saves that name', async () => {
    let newer = false;
    const saveAgentVersion = vi.fn((name: string) =>
      Promise.resolve(template({ name, version: 4, sandbox_profile: 'wide' })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer
              ? template({ name, version: 3, sandbox_profile: 'wide' })
              : template({ name, sandbox_profile: 'small' }),
          ),
        listAgentVersions: () =>
          Promise.resolve(
            newer
              ? [version(1, false), version(2, false), version(3, true)]
              : [version(1, false), version(2, true)],
          ),
        saveAgentVersion,
      }),
      asOwner,
    );
    await enabledSave('Save as v3');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Sandbox profile' })).toHaveTextContent(
        /^small — /,
      );
    });
    newer = true;
    refocusWindow();
    const save = await enabledSave('Save as v4');
    await settleReads();
    expect(screen.getByRole('combobox', { name: 'Sandbox profile' })).toHaveTextContent(/^wide$/);
    await userEvent.setup().click(save);
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ sandbox_profile: 'wide' }),
      );
    });
  });

  it('an unchanged form follows a newer copy to a kind the kinds read has not brought yet, then takes its settings', async () => {
    let newer = false;
    let release: (() => void) | undefined;
    const relay = kind({
      name: 'relay',
      description: 'Passes messages on.',
      kind_settings_schema: {
        type: 'object',
        properties: { model: { type: 'string', title: 'Model' } },
      },
    });
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer
              ? template({ name, version: 3, kind: 'relay', kind_settings: { model: 'large' } })
              : template({ name }),
          ),
        listAgentKinds: () =>
          newer
            ? new Promise((resolve) => {
                release = () => {
                  resolve({ items: [kind(), relay], total: 2 });
                };
              })
            : Promise.resolve({ items: [kind()], total: 1 }),
      }),
      asOwner,
    );
    await enabledSave('Save as v3');
    const kindSelect = () => screen.getByRole('combobox', { name: 'Kind' });
    expect(kindSelect()).toHaveTextContent('claude-code — A coding agent.');
    newer = true;
    refocusWindow();
    await settleReads();
    expect(kindSelect()).toHaveTextContent('relay (not installed)');
    release?.();
    await settleReads();
    expect(kindSelect()).toHaveTextContent('relay — Passes messages on.');
    expect(screen.getByRole('heading', { level: 2, name: 'Kind settings' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Model' })).toHaveValue('large');
    expect(screen.getByRole('button', { name: /^Save as/ })).toBeEnabled();
  });

  it('a changed form holds through a re-read that pins the tools, and saves no tools for the default it followed', async () => {
    let newer = false;
    const saveAgentVersion = vi.fn((name: string) =>
      Promise.resolve(template({ name, version: 4 })),
    );
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer ? template({ name, version: 3, tools: ['docs_search'] }) : template({ name }),
          ),
        listAgentVersions: () =>
          Promise.resolve(
            newer
              ? [version(1, false), version(2, false), version(3, true)]
              : [version(1, false), version(2, true)],
          ),
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await enabledSave('Save as v3');
    await user.type(file, ' EDITED');
    newer = true;
    refocusWindow();
    await waitFor(() => {
      expect(screen.getAllByTestId('agent-version')).toHaveLength(3);
    });
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
    expect(screen.getByText(DEFAULT_TOOLS_LINE)).toBeInTheDocument();
    await user.click(await enabledSave('Save as v4'));
    await waitFor(() => {
      expect(saveAgentVersion).toHaveBeenCalledWith(
        'writer',
        expect.objectContaining({ tools: null, instructions: 'Write the notes. EDITED' }),
      );
    });
  });

  it('a save reads as in flight until the template and its history are read again, then offers the next version', async () => {
    let release: ((value: AgentTemplateVersion[]) => void) | undefined;
    let saved = false;
    const saveAgentVersion = vi.fn((name: string) => {
      saved = true;
      return Promise.resolve(template({ name, version: 3 }));
    });
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(saved ? template({ name, version: 3 }) : template({ name })),
        listAgentVersions: () =>
          saved
            ? new Promise<AgentTemplateVersion[]>((resolve) => {
                release = resolve;
              })
            : Promise.resolve([version(1, false), version(2, true)]),
        saveAgentVersion,
      }),
      asOwner,
    );
    await userEvent.setup().click(await enabledSave('Save as v3'));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await waitFor(() => {
      expect(release).toBeDefined();
    });
    expect(saveAgentVersion).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    release?.([version(1, false), version(2, false), version(3, true)]);
    expect(await screen.findByRole('button', { name: 'Save as v4' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save as v4' })).toHaveFocus();
    expect(screen.getAllByTestId('agent-version')).toHaveLength(3);
  });

  it('a changed form that saves after a held re-read shows what it saved while the re-read is in flight, then takes the different copy it brings', async () => {
    let newer = false;
    let saved = false;
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const savedCopy = template({ version: 4, instructions: 'Write the notes. EDITED' });
    const saveAgentVersion = vi.fn(() => {
      saved = true;
      return Promise.resolve(savedCopy);
    });
    let reread = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          saved
            ? held.then(() =>
                template({ name, version: 4, instructions: 'Write the notes the server holds.' }),
              )
            : Promise.resolve(
                newer
                  ? template({ name, version: 3, instructions: 'Write the newer notes.' })
                  : template({ name }),
              ),
        listAgentVersions: () => {
          if (!saved) {
            return Promise.resolve(
              newer
                ? [version(1, false), version(2, false), version(3, true)]
                : [version(1, false), version(2, true)],
            );
          }
          reread = true;
          return held.then(() => [
            version(1, false),
            version(2, false),
            version(3, false),
            version(4, true),
          ]);
        },
        saveAgentVersion,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await enabledSave('Save as v3');
    await user.type(file, ' EDITED');
    newer = true;
    refocusWindow();
    await waitFor(() => {
      expect(screen.getAllByTestId('agent-version')).toHaveLength(3);
    });
    await user.click(await enabledSave('Save as v4'));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await waitFor(() => {
      expect(reread).toBe(true);
    });
    await settleReads();
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    release?.();
    expect(await screen.findByRole('button', { name: 'Save as v5' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes the server holds.',
    );
  });

  it('a changed form that saves after a held re-read keeps what it saved under the notice when the re-read fails, and takes the different copy Retry brings', async () => {
    let newer = false;
    let saved = false;
    let down = false;
    const read = <T,>(value: () => T) => {
      return (): Promise<T> =>
        down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve(value());
    };
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: read(() =>
          saved
            ? template({ version: 4, instructions: 'Write the notes the server holds.' })
            : newer
              ? template({ version: 3, instructions: 'Write the newer notes.' })
              : template(),
        ),
        listAgentVersions: read(() =>
          saved
            ? [version(1, false), version(2, false), version(3, false), version(4, true)]
            : newer
              ? [version(1, false), version(2, false), version(3, true)]
              : [version(1, false), version(2, true)],
        ),
        saveAgentVersion: (name: string) => {
          saved = true;
          down = true;
          return Promise.resolve(
            template({ name, version: 4, instructions: 'Write the notes. EDITED' }),
          );
        },
      }),
      asOwner,
    );
    const user = userEvent.setup();
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    await enabledSave('Save as v3');
    await user.type(file, ' EDITED');
    newer = true;
    refocusWindow();
    await waitFor(() => {
      expect(screen.getAllByTestId('agent-version')).toHaveLength(3);
    });
    await user.click(await enabledSave('Save as v4'));
    expect(await screen.findByText(REFRESH_NOTICE)).toHaveTextContent('bad gateway');
    expect(await enabledSave('Save as v5')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. EDITED',
    );
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the notes the server holds.',
      );
    });
    expect(screen.getByRole('button', { name: 'Save as v5' })).toBeEnabled();
    expect(screen.queryByText(REFRESH_NOTICE)).toBeNull();
  });

  it('an agent whose active version is older than its newest offers the version after the newest', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) => Promise.resolve(template({ name, version: 2 })),
        listAgentVersions: () =>
          Promise.resolve([
            version(1, false),
            version(2, true),
            version(3, false),
            version(4, false),
          ]),
      }),
      asOwner,
    );
    expect(await enabledSave('Save as v5')).toBeInTheDocument();
  });

  it('Reload waits for the copy as for an opening read, then opens the form on it', async () => {
    let release: ((value: AgentTemplate) => void) | undefined;
    let held = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          held
            ? new Promise<AgentTemplate>((resolve) => {
                release = resolve;
              })
            : Promise.resolve(template({ name })),
        saveAgentVersion: () =>
          Promise.reject(new ApiConflictError('agent writer has a newer version 3')),
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    const alert = await screen.findByRole('alert');
    held = true;
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByTestId('agent-editor-loading')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Agent file' })).toBeNull();
    await waitFor(() => {
      expect(release).toBeDefined();
    });
    release?.(template({ name: 'writer', instructions: 'Write the new notes.' }));
    expect(await screen.findByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the new notes.',
    );
  });

  it('Reload reopens the form with focus on Save', async () => {
    let newer = false;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(
            newer ? template({ name, instructions: 'Write the new notes.' }) : template({ name }),
          ),
        saveAgentVersion: () =>
          Promise.reject(new ApiConflictError('agent writer has a newer version 3')),
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await user.click(await enabledSave('Save as v3'));
    const alert = await screen.findByRole('alert');
    newer = true;
    within(alert).getByRole('button', { name: 'Reload' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the new notes.',
      );
    });
    expect(screen.getByRole('button', { name: 'Save as v3' })).toHaveFocus();
  });

  it('a rollback closes its confirm, waits for the copy, and reopens the form with focus on Save', async () => {
    const rolledBack = template({ version: 1, instructions: 'Write the first notes.' });
    const rollbackAgent = vi.fn(() => Promise.resolve(rolledBack));
    let release: ((value: AgentTemplate) => void) | undefined;
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          rollbackAgent.mock.calls.length > 0
            ? new Promise<AgentTemplate>((resolve) => {
                release = resolve;
              })
            : Promise.resolve(template({ name })),
        listAgentVersions: () => Promise.resolve([version(1, false), version(2, true)]),
        rollbackAgent,
      }),
      asOwner,
    );
    const user = userEvent.setup();
    await screen.findAllByTestId('agent-version');
    await user.click(screen.getByRole('button', { name: 'Roll back to v1…' }));
    const confirm = screen.getByRole('dialog', { name: 'Roll back writer to v1?' });
    await user.click(within(confirm).getByRole('button', { name: 'Roll back' }));
    expect(await screen.findByTestId('agent-editor-loading')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(release).toBeDefined();
    });
    act(() => {
      release?.(rolledBack);
    });
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
        'Write the first notes.',
      );
    });
    expect(screen.getByRole('button', { name: 'Save as v3' })).toHaveFocus();
  });
});

describe('the editor of an agent shared with the session', () => {
  const sharee = fullProjection({ user_id: 'u-bob' });

  it('offers no owner act: no Save, Roll back, Share… or Delete, and the form reads only', async () => {
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        getAgent: (name: string) =>
          Promise.resolve(template({ name, visibility: 'shared', shared_with: '*' })),
        listAgentVersions: () => Promise.resolve([version(1, false), version(2, true)]),
      }),
      { projection: sharee },
    );
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    expect(file).toHaveAttribute('readonly');
    expect(file).toBeEnabled();
    expect(screen.getByTestId('agent-read-only')).toHaveTextContent(
      'Shared with you. Only its owner can change this agent.',
    );
    expect(await screen.findAllByTestId('agent-version')).toHaveLength(2);
    expect(screen.getByTestId('agent-sharing')).toHaveTextContent('Shared');
    expect(screen.queryByRole('button', { name: /^Save as/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Roll back to v1…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it("offers the owner's acts to a key of the template's owner", async () => {
    renderWithProviders(<AgentsPage search={{ agent: 'writer' }} />, stubClient(), {
      projection: fullProjection({ user_id: 'key-1', owner_user_id: 'u-test' }),
    });
    expect(await enabledSave('Save as v3')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Share…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });
});

describe("the editor of the owner's agent, by the role's grants", () => {
  const READ: MeProjection['routes'] = [
    { path: '/api/agents', methods: ['GET'] },
    { path: '/api/agents/{name}', methods: ['GET'] },
    { path: '/api/agents/{name}/versions', methods: ['GET'] },
  ];
  const openWriter = (routes: MeProjection['routes']) =>
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({
        listAgentVersions: () => Promise.resolve([version(1, false), version(2, true)]),
      }),
      { projection: scopedProjection({ routes }) },
    );

  it('a role that only reads agents offers no act, and says saving is outside the access', async () => {
    openWriter(READ);
    const file = await screen.findByRole('textbox', { name: 'Agent file' });
    expect(file).toHaveAttribute('readonly');
    expect(file).toBeEnabled();
    expect(screen.getByTestId('agent-read-only')).toHaveTextContent(
      'Saving this agent is outside your access — it is shown read-only.',
    );
    expect(await screen.findAllByTestId('agent-version')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Save as/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Roll back to v1…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('a role that writes agents offers every act, with no line', async () => {
    openWriter([
      { path: '/api/agents/{name}', methods: ['GET', 'DELETE'] },
      { path: '/api/agents/{name}/versions', methods: ['GET', 'POST'] },
      { path: '/api/agents/{name}/rollback', methods: ['POST'] },
      { path: '/api/agents/{name}/share', methods: ['POST'] },
    ]);
    expect(await screen.findByRole('button', { name: /^Save as/ })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Roll back to v1…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.queryByTestId('agent-read-only')).toBeNull();
  });
});

describe('an act on an existing agent that ends after its dialog was cancelled', () => {
  const HISTORY = () => Promise.resolve([version(1, false), version(2, true), version(3, false)]);

  it('a rollback leaves the confirm opened since, and the unsaved edits', async () => {
    const rollback = heldWrite();
    const getAgent = vi.fn((name: string) => Promise.resolve(template({ name, version: 2 })));
    renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ getAgent, listAgentVersions: HISTORY, rollbackAgent: rollback.write }),
      asOwner,
    );
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Roll back to v1…' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.type(screen.getByRole('textbox', { name: 'Agent file' }), ' More.');
    await user.click(screen.getByRole('button', { name: 'Roll back to v3…' }));
    const reads = getAgent.mock.calls.length;

    await rollback.land(template({ version: 1 }));
    expect(screen.getByRole('dialog', { name: 'Roll back writer to v3?' })).toBeInTheDocument();
    await cancelDialog(screen.getByRole('dialog'));
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue(
      'Write the notes. More.',
    );
    expect(getAgent.mock.calls.length).toBeGreaterThan(reads);
  });

  it('a delete leaves the person on the agent they opened since', async () => {
    const remove = heldWrite();
    const { navigate, rerender } = renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ deleteAgent: remove.write }),
      asOwner,
    );
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await cancelDialog(screen.getByRole('dialog'));
    rerender(<AgentsPage search={{ agent: 'planner' }} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'planner' })).toBeInTheDocument();

    await remove.land({ name: 'writer' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['rollbackAgent', 'Roll back to v1…', 'Roll back', 'roll back agent writer to version 1'],
    ['deleteAgent', 'Delete', 'Delete agent', 'delete agent writer'],
  ])(
    'a refused %s is said under the header until the next dialog opens',
    async (route, opener, confirm, about) => {
      const act = heldWrite();
      renderWithProviders(
        <AgentsPage search={{ agent: 'writer' }} />,
        stubClient({ listAgentVersions: HISTORY, [route]: act.write }),
        asOwner,
      );
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      await user.click(await screen.findByRole('button', { name: opener }));
      await user.click(screen.getByRole('button', { name: confirm }));
      await cancelDialog(screen.getByRole('dialog'));

      await act.refuse(new ApiConflictError('agent writer has 2 open sessions'));
      const line = `Could not ${about}: agent writer has 2 open sessions`;
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: opener }));
      expect(screen.queryByText(line)).not.toBeInTheDocument();
    },
  );

  it.each([
    ['another agent', { agent: 'planner' }, 'planner'],
    ['the explorer', {}, 'Agents'],
  ])('a refused delete is said on %s the person moved to', async (_where, search, heading) => {
    const remove = heldWrite();
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ agent: 'writer' }} />,
      stubClient({ deleteAgent: remove.write }),
      asOwner,
    );
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await cancelDialog(screen.getByRole('dialog'));
    rerender(<AgentsPage search={search} />);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();

    await remove.refuse(new ApiConflictError('agent writer has 2 open sessions'));
    expect(
      screen.getByText('Could not delete agent writer: agent writer has 2 open sessions'),
    ).toBeInTheDocument();
    rerender(<AgentsPage search={{ create: true }} />);
    expect(screen.queryByText(/^Could not delete agent writer/)).not.toBeInTheDocument();
  });

  it('a refused folder delete is said under the explorer header until the next dialog opens', async () => {
    const remove = heldWrite();
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listToolMeta: () =>
          Promise.resolve({
            folders: [{ id: 'f1', name: 'Writing', parent_id: null }],
            meta: [],
          }),
        deleteFolder: remove.write,
      }),
      asOwner,
    );
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Delete folder Writing' }));
    await user.click(screen.getByRole('button', { name: 'Delete folder' }));
    await cancelDialog(screen.getByRole('dialog'));

    await remove.refuse(new ApiConflictError('the folder is not empty'));
    const line = 'Could not delete folder Writing: the folder is not empty';
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rename folder Writing' }));
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });
});
