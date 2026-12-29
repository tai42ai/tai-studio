// The create/mint dialog mounts the full policy editor plus the template and
// condition-validate seams, so its flows are a heavy render chain; userEvent runs
// without its inter-key delay, and correctness stays gated by real assertions and
// awaited signals.
import { type ApiClient, ApiError, type TokensPayload } from '@tai42/api-client';
import {
  goBack,
  heldWrite,
  pressHeld,
  refocusWindow,
  standOn,
  unheldLineEnds,
} from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiKeysTab } from './ApiKeysTab';
import {
  clickWhenInteractable,
  fullProjection,
  renderWithProviders,
  scopedProjection,
} from './test-utils';

/** A service-principal row as `listPrincipals` returns it. */
function servicePrincipal(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    user_id: 'svc-1',
    kind: 'service' as const,
    display_name: 'Acme Bot',
    created_by: 'u-test',
    disabled: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

/** An editable role body as `listRoles` returns it. */
function role(name: string) {
  return {
    name,
    allow_all: false,
    base_tier: 'editor',
    condition: null,
    description: '',
    grants: {},
    scopes: [],
  };
}

function tokens(): TokensPayload {
  return [
    {
      condition: null,
      principal: null,
      orphaned: false,
      user_id: 'alice',
      description: 'Alice key',
      scopes: ['admin'],
      policy_data: {},
    },
  ];
}
/** A key seeded with both a saved inline condition and policy data, so the
 * edit-dialog "Remove condition" / "Clear policy data" affordances have something
 * to remove. */
function seededTokens(): TokensPayload {
  return [
    {
      principal: null,
      orphaned: false,
      user_id: 'alice',
      description: 'Alice key',
      scopes: ['admin'],
      policy_data: { limit: 5 },
      condition: { content: '.policy.limit > 0' },
    },
  ];
}
function scopes(): Record<string, string> {
  return {
    'https://a.com': 'admin',
    'https://b.com': 'admin',
    'https://c.com': 'read',
    'https://pub': 'public',
  };
}

type Stub = Partial<Record<keyof ApiClient, unknown>>;
function stubClient(methods: Stub): ApiClient {
  return methods as unknown as ApiClient;
}
function baseStub(overrides: Stub = {}): ApiClient {
  return stubClient({
    listTokensPayload: vi.fn(() => Promise.resolve(tokens())),
    listScopes: vi.fn(() => Promise.resolve(scopes())),
    getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: true, providers: [] })),
    listTemplates: vi.fn(() => Promise.resolve(['ac_tier', 'ac_rate_limit'])),
    validateCondition: vi.fn(() => Promise.resolve({ ok: true, result: null })),
    listAuthRoutes: vi.fn(() => Promise.resolve([])),
    listPublicRoutes: vi.fn(() => Promise.resolve([])),
    listSubMcp: vi.fn(() => Promise.resolve({})),
    listPrincipals: vi.fn(() => Promise.resolve([])),
    listRoles: vi.fn(() => Promise.resolve([])),
    ...overrides,
  });
}

function renderTab(
  ui: Parameters<typeof renderWithProviders>[0],
  opts: Parameters<typeof renderWithProviders>[1],
) {
  return renderWithProviders(ui, { projection: fullProjection(), ...opts });
}

describe('ApiKeysTab — create key', () => {
  it('creates a key and shows the minted key once', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-generated-123');
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      // Under an admin projection the picker defaults to the caller's own principal,
      // so the mint body carries that owner explicitly.
      expect(createApiKey).toHaveBeenCalledWith({
        user_id: 'bob',
        description: 'Bob key',
        scopes: ['admin'],
        owner_user_id: 'u-test',
      });
    });

    // The raw key is shown once…
    expect(await screen.findByText('sk-generated-123')).toBeInTheDocument();
    // …and is gone from the DOM after the dialog is dismissed (show-once).
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByText('sk-generated-123')).not.toBeInTheDocument();
    });
  });

  it('offers no scope named after the served public marker', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="open" />, {
      client: baseStub({
        listScopes: vi.fn(() => Promise.resolve({ ...scopes(), 'https://open': 'open' })),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    expect(await screen.findByRole('checkbox', { name: 'admin' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'open' })).not.toBeInTheDocument();
  });

  it('reopens a blank create form with the minted key cleared', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-generated-123');
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    // Dismiss the show-once minted-key dialog.
    await clickWhenInteractable(user, await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByText('sk-generated-123')).not.toBeInTheDocument();
    });

    // Reopen: the form is blank (no pre-filled user_id/description/scopes) and the
    // minted key never resurfaces from stale mutation state.
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    expect(screen.getByLabelText('Key user ID')).toHaveValue('');
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'admin' })).not.toBeChecked();
    expect(screen.queryByText('sk-generated-123')).not.toBeInTheDocument();
  });

  it('round-trips policy_data key/value rows into the create body', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-x');
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Add Policy data row' }));
    await user.type(screen.getByLabelText('Policy data key 1'), 'limit');
    await user.type(screen.getByLabelText('Policy data value 1'), '7');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    // A JSON-parseable value becomes its typed value (number 7), not the string "7".
    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith({
        user_id: 'bob',
        description: 'Bob key',
        scopes: ['read'],
        owner_user_id: 'u-test',
        policy_data: { limit: 7 },
      });
    });
  });

  it('does not block save when an inline jq condition fails its Test — warns, and saves anyway', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-x');
    const validateCondition = vi
      .fn()
      .mockRejectedValue(new ApiError('jq: syntax error, unexpected end of file', 400));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey, validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit >');

    // A failed Test surfaces the guard's compiler error verbatim…
    await user.click(screen.getByRole('button', { name: 'Test condition' }));
    expect(await screen.findByText('jq: syntax error, unexpected end of file')).toBeInTheDocument();
    // …and raises a NON-BLOCKING warning next to Save — the Test never gates the POST.
    expect(await screen.findByText(/failed its last test/)).toBeInTheDocument();

    // Saving proceeds despite the failed Test; the server re-validates at enforcement.
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'bob',
          condition: { content: '.policy.limit >' },
        }),
      );
    });
  });

  it('clears the failed-Test warning once the condition is edited', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi
      .fn()
      .mockRejectedValue(new ApiError('jq: syntax error, unexpected end of file', 400));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit >');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));
    expect(await screen.findByText(/failed its last test/)).toBeInTheDocument();

    // Editing the condition clears the last Test result and its Save warning.
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), ' 0');
    expect(screen.queryByText(/failed its last test/)).not.toBeInTheDocument();
  });

  it('the Test button sends {condition, sample_context} and badges an allowed sample', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn().mockResolvedValue({ ok: true, result: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText('allows sample')).toBeInTheDocument();
    await waitFor(() => {
      expect(validateCondition).toHaveBeenCalled();
    });
    const body = validateCondition.mock.calls[0]?.[0] as Record<string, unknown>;
    // The Test compiles the inline jq the author typed, with the sample context so an
    // enforcement-faithful allow/deny is evaluated — and carries nothing else.
    expect(body.condition).toEqual({ content: '.policy.limit > 0' });
    expect(body.sample_context).toMatchObject({ sub: 'anon', scopes: [] });
    expect(Object.keys(body).sort()).toEqual(['condition', 'sample_context']);
  });

  it('the Test sends the render parameters, and its result stands for the condition it tested', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn().mockResolvedValue({ ok: true, result: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Condition' }),
      '.policy.limit > {{{{ floor }}',
    );
    await user.click(screen.getByRole('button', { name: 'Add render parameters' }));
    await user.type(screen.getByLabelText('Condition render parameters key 1'), 'floor');
    await user.type(screen.getByLabelText('Condition render parameters value 1'), '3');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText('allows sample')).toBeInTheDocument();
    expect(validateCondition).toHaveBeenCalledWith(
      expect.objectContaining({
        condition: { content: '.policy.limit > {{ floor }}', kwargs: { floor: 3 } },
      }),
    );

    await user.type(screen.getByLabelText('Condition render parameters value 1'), '0');
    expect(screen.queryByText('allows sample')).not.toBeInTheDocument();
  });

  it('keeps the focus on Test condition while the Test runs, and sends it once', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn(() => new Promise<never>(() => undefined));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    const test = screen.getByRole('button', { name: 'Test condition' });
    await user.click(test);
    await pressHeld(test);
    expect(validateCondition).toHaveBeenCalledTimes(1);
  });

  it('the Test button badges a denied sample when the guard returns result false', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn().mockResolvedValue({ ok: true, result: false });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText('denies sample')).toBeInTheDocument();
  });

  it('the Test button badges compile-only (no sample) when the sample editor is blank', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn().mockResolvedValue({ ok: true, result: null });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    await user.clear(screen.getByLabelText('Sample context (JSON)'));
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText('compiles (no sample evaluated)')).toBeInTheDocument();
    const body = validateCondition.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body.condition).toEqual({ content: '.policy.limit > 0' });
    // A blank sample editor sends NO sample_context — the guard compiles only.
    expect(body).not.toHaveProperty('sample_context');
  });

  it('surfaces the guard 400 lock-out message VERBATIM and never rephrases it', async () => {
    const user = userEvent.setup({ delay: null });
    const lockout =
      'condition rendered empty — this would lock the key out of every request; refusing to save';
    const validateCondition = vi.fn().mockRejectedValue(new ApiError(lockout, 400));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.missing');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText(lockout)).toBeInTheDocument();
  });

  it('blocks the Test with a loud field error on malformed sample-context JSON (no request)', async () => {
    const user = userEvent.setup({ delay: null });
    const validateCondition = vi.fn();
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ validateCondition }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    const sample = screen.getByLabelText('Sample context (JSON)');
    await user.clear(sample);
    await user.type(sample, 'not json');
    await user.click(screen.getByRole('button', { name: 'Test condition' }));

    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(validateCondition).not.toHaveBeenCalled();
  });

  it('stored-template mode sends a condition with an id + kwargs and no inline content', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-x');
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));

    await user.click(await screen.findByRole('combobox', { name: 'Condition' }));
    await user.click(await screen.findByRole('option', { name: 'ac_tier' }));

    await user.click(screen.getByRole('button', { name: 'Add render parameters' }));
    await user.type(screen.getByLabelText('Condition render parameters key 1'), 'tier');
    await user.type(screen.getByLabelText('Condition render parameters value 1'), 'pro');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith(
        expect.objectContaining({
          condition: { id: 'ac_tier', kwargs: { tier: 'pro' } },
        }),
      );
    });
    // Mutually exclusive by construction: no inline content rides alongside the id.
    const body = createApiKey.mock.calls[0]?.[0] as { condition: { content?: string } };
    expect(body.condition.content).toBeUndefined();
  });

  it('the clear affordances are absent in create mode (nothing to clear)', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ listTokensPayload: vi.fn(() => Promise.resolve(seededTokens())) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));

    expect(screen.queryByRole('button', { name: 'Remove condition' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear policy data' })).not.toBeInTheDocument();
  });

  it('admin picker lists self and every service principal, and the mint body carries the chosen owner', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-svc');
    const listPrincipals = vi.fn(() => Promise.resolve([servicePrincipal()]));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey, listPrincipals }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));

    // The caller's own principal leads the list, then every service principal.
    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
    expect(await screen.findByRole('option', { name: 'Test User (you)' })).toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Acme Bot' }));

    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: 'bob', owner_user_id: 'svc-1' }),
      );
    });
  });

  it("keeps the principals and the roles over a failed re-read, said on the create dialog's line", async () => {
    const user = userEvent.setup({ delay: null });
    let down = false;
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        listPrincipals: vi.fn(() =>
          down
            ? Promise.reject(new ApiError('principals down', 502))
            : Promise.resolve([servicePrincipal({ user_id: 'svc-1', display_name: 'Bot' })]),
        ),
        listRoles: vi.fn(() =>
          down
            ? Promise.reject(new ApiError('roles down', 502))
            : Promise.resolve([role('editor')]),
        ),
      }),
    });
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create API key' });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Principal' }));
    await user.click(await screen.findByRole('option', { name: 'Create a service principal…' }));
    await user.type(within(dialog).getByLabelText('Display name'), 'New Bot');
    down = true;
    refocusWindow();
    const line = await within(dialog).findByText(/^Could not refresh create API key: /);
    await waitFor(() => {
      expect(line).toHaveTextContent('principals down');
    });
    expect(line).toHaveTextContent('roles down');
    expect(within(dialog).getByLabelText('Display name')).toHaveValue('New Bot');
    expect(within(dialog).getByRole('combobox', { name: 'Role' })).toBeEnabled();
  });

  it('creates a service principal inline, selects it, and mints the key owned by it', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-new');
    const createPrincipal = vi
      .fn()
      .mockResolvedValue(servicePrincipal({ user_id: 'svc-new', display_name: 'New Bot' }));
    const listRoles = vi.fn(() => Promise.resolve([role('editor')]));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey, createPrincipal, listRoles }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));

    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
    await user.click(await screen.findByRole('option', { name: 'Create a service principal…' }));

    await user.type(screen.getByLabelText('Display name'), 'New Bot');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));

    await waitFor(() => {
      expect(createPrincipal).toHaveBeenCalledWith({
        kind: 'service',
        display_name: 'New Bot',
        role: 'editor',
      });
    });

    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: 'bob', owner_user_id: 'svc-new' }),
      );
    });
  });

  it('reads the principals again after an inline create, so the new one stays offered after another pick', async () => {
    const user = userEvent.setup({ delay: null });
    const created = servicePrincipal({ user_id: 'svc-new', display_name: 'New Bot' });
    let listed: unknown[] = [];
    const listPrincipals = vi.fn(() => Promise.resolve(listed));
    const createPrincipal = vi.fn(() => {
      listed = [created];
      return Promise.resolve(created);
    });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        listPrincipals,
        createPrincipal,
        listRoles: vi.fn(() => Promise.resolve([role('editor')])),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
    await user.click(await screen.findByRole('option', { name: 'Create a service principal…' }));
    await user.type(screen.getByLabelText('Display name'), 'New Bot');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    await waitFor(() => {
      expect(listPrincipals.mock.results.length).toBeGreaterThan(1);
    });

    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
    await user.click(await screen.findByRole('option', { name: 'Test User (you)' }));
    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));

    expect(await screen.findByRole('option', { name: 'New Bot' })).toBeInTheDocument();
  });

  it('a non-admin sees a fixed owner line, no picker, and mints without an owner_user_id', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockResolvedValue('sk-self');
    const listPrincipals = vi.fn();
    renderWithProviders(
      <ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />,
      {
        client: baseStub({ createApiKey, listPrincipals }),
        projection: scopedProjection({
          owner_user_id: null,
          scopes: ['read'],
          routes: [{ path: '/api/auth/api-keys', methods: ['POST'] }],
        }),
      },
    );

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));

    // No picker — the server forces self-ownership; the owner is shown read-only.
    expect(screen.queryByRole('combobox', { name: 'Principal' })).not.toBeInTheDocument();
    expect(screen.getByText('Owned by Test User (human)')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(createApiKey).toHaveBeenCalledWith({
        user_id: 'bob',
        description: 'Bob key',
        scopes: ['read'],
      });
    });
    // A non-admin never fetches the admin-only principals list.
    expect(listPrincipals).not.toHaveBeenCalled();
  });

  it('surfaces a create failure loudly', async () => {
    const user = userEvent.setup({ delay: null });
    const createApiKey = vi.fn().mockRejectedValue(new Error('user_id already exists'));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('user_id already exists')).toBeInTheDocument();
  });

  it('after a refused create, a create blocked by a blank key user ID shows that error and no refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'user_id already exists';
    const createApiKey = vi.fn().mockRejectedValue(new ApiError(refusal, 409));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Key user ID'));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Key user ID is required.')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(createApiKey).toHaveBeenCalledOnce();
  });

  it('after a refused principal create, a create blocked by a blank display name shows that error and no refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'display_name is too long';
    const createPrincipal = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    const listRoles = vi.fn(() => Promise.resolve([role('editor')]));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createPrincipal, listRoles }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
    await user.click(await screen.findByRole('option', { name: 'Create a service principal…' }));
    await user.type(screen.getByLabelText('Display name'), 'New Bot');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Display name'));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));

    expect(await screen.findByText('A display name is required.')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(createPrincipal).toHaveBeenCalledOnce();
  });

  /** Open the create dialog, fill it and send it. */
  async function sendCreate(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));
  }

  it('cannot be left while the create runs, so the key is shown, and only Done leaves the key', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const create = heldWrite();
    standOn('/settings');
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey: create.write }),
    });
    await screen.findByText('alice');
    await sendCreate(user);
    await waitFor(() => {
      expect(create.write).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Create API key' })).toBeInTheDocument();
    await goBack();
    expect(window.location.pathname).toBe('/settings');

    await create.land('sk-late');
    expect(screen.getByText('sk-late')).toBeInTheDocument();
    await goBack();
    expect(window.location.pathname).toBe('/settings');
    expect(screen.getByText('sk-late')).toBeInTheDocument();
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('sk-late')).not.toBeInTheDocument();
    await goBack();
    expect(window.location.pathname).toBe('/before');
  });

  it('can be left once the create is refused', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const create = heldWrite();
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ createApiKey: create.write }),
    });
    await screen.findByText('alice');
    await sendCreate(user);
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).toBeDisabled();

    await create.refuse(new ApiError('user_id already exists', 409));
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names the owner the create sent, not one picked since', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const create = heldWrite();
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        createApiKey: create.write,
        listPrincipals: vi.fn(() =>
          Promise.resolve([
            servicePrincipal({ user_id: 'svc-1', display_name: 'First Bot' }),
            servicePrincipal({ user_id: 'svc-2', display_name: 'Second Bot' }),
          ]),
        ),
      }),
    });
    const pickOwner = async (name: RegExp): Promise<void> => {
      await user.click(await screen.findByRole('combobox', { name: 'Principal' }));
      await user.click(await screen.findByRole('option', { name }));
    };
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    await pickOwner(/First Bot/);
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await pickOwner(/Second Bot/);

    await create.land('sk-owned');
    expect(screen.getByText('Owned by First Bot (service)')).toBeInTheDocument();
  });

  it('keeps the chosen owner where a cancelled inline principal create lands', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const create = heldWrite();
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        createPrincipal: create.write,
        listRoles: vi.fn(() => Promise.resolve([role('editor')])),
      }),
    });
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Create key' }));
    const picker = await screen.findByRole('combobox', { name: 'Principal' });
    const chosen = picker.textContent;
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: 'Create a service principal…' }));
    await user.type(screen.getByLabelText('Display name'), 'New Bot');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    const form = screen.getByRole('form', { name: 'Create a service principal' });
    await user.click(within(form).getByRole('button', { name: 'Cancel' }));

    await create.land(servicePrincipal({ user_id: 'svc-new', display_name: 'New Bot' }));
    expect(screen.getByRole('combobox', { name: 'Principal' })).toHaveTextContent(chosen);
  });
});
