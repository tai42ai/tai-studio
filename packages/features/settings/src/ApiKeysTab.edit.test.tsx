// The edit dialog mounts the full policy editor plus the template and condition
// seams, so its flows are a heavy render chain; userEvent runs without its inter-key delay.
import { type ApiClient, ApiError, type TokensPayload } from '@tai42/api-client';
import { refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiKeysTab } from './ApiKeysTab';
import { POLICY_DATA_KEPT } from './PolicySection';
import { clickWhenInteractable, fullProjection, renderWithProviders } from './test-utils';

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
/** A key seeded with both a saved inline condition and policy data, so the edit
 * dialog's "Remove condition" / "Clear policy data" affordances have something to remove. */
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
    ...overrides,
  });
}

function renderTab(
  ui: Parameters<typeof renderWithProviders>[0],
  opts: Parameters<typeof renderWithProviders>[1],
) {
  return renderWithProviders(ui, { projection: fullProjection(), ...opts });
}

describe('ApiKeysTab — edit key', () => {
  it("keeps the open edit dialog and its draft over a failed re-read of the keys, said on the screen's line", async () => {
    const user = userEvent.setup({ delay: null });
    let down = false;
    const listTokensPayload = vi.fn(() =>
      down ? Promise.reject(new ApiError('keys down', 502)) : Promise.resolve(tokens()),
    );
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ listTokensPayload }),
    });
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    down = true;
    refocusWindow();
    expect(await screen.findByText('Could not refresh settings: keys down')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toHaveValue('Alice v2');
  });

  it('pre-fills the edit dialog from the stored policy fields', async () => {
    const user = userEvent.setup({ delay: null });
    const withPolicy: TokensPayload = [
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
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ listTokensPayload: vi.fn(() => Promise.resolve(withPolicy)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    expect(screen.getByRole('textbox', { name: 'Condition' })).toHaveValue('.policy.limit > 0');
    expect(screen.getByLabelText('Policy data key 1')).toHaveValue('limit');
    expect(screen.getByLabelText('Policy data value 1')).toHaveValue('5');
  });

  it('edits a key description and scopes', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith('alice', {
        description: 'Alice v2',
        scopes: ['admin', 'read'],
      });
    });
  });

  it('a description-only edit omits scopes, so the stored scopes are kept', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Toggling a scope off and on again leaves the choice as it opened.
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith('alice', { description: 'Alice v2' });
    });
  });

  /** Tick `read` and save, against a write that fails with `failure`; then untick it and save again. */
  async function saveThenTakeBack(failure: Error): Promise<ReturnType<typeof vi.fn>> {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey }),
    });
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(failure.message)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'read' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledTimes(2);
    });
    return editApiKey;
  }

  it.each([
    ['the reply lost', new TypeError('Failed to fetch')],
    ['a gateway error', new ApiError('Bad Gateway', 502)],
    ['a conflict met once the scopes were saved', new ApiError('the rest of the edit was', 409)],
  ])(
    'sends the scopes shown after a save that may have landed (%s), back as they were',
    async (_name, failure) => {
      const editApiKey = await saveThenTakeBack(failure);
      expect(editApiKey).toHaveBeenLastCalledWith('alice', {
        description: 'Alice key',
        scopes: ['admin'],
      });
    },
  );

  it('omits scopes back as they were after a save the server refused', async () => {
    const editApiKey = await saveThenTakeBack(new ApiError('scope read is not served', 400));
    expect(editApiKey).toHaveBeenLastCalledWith('alice', { description: 'Alice key' });
  });

  it('shows a scope the key holds that no route gives any more, and saves the key without it', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const held = tokens().map((key) => ({ ...key, scopes: ['admin', 'retired'] }));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(held)) }),
    });
    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    const retired = screen.getByRole('checkbox', { name: 'retired' });
    expect(retired).toBeChecked();
    await user.click(retired);
    expect(screen.getByRole('checkbox', { name: 'retired' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith('alice', {
        description: 'Alice key',
        scopes: ['admin'],
      });
    });
  });

  it('after a refused edit, an edit blocked by a blank description shows that error and no refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'scope ghost is not served';
    const editApiKey = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(desc);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('A description is required.')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(editApiKey).toHaveBeenCalledOnce();
  });

  it('"Remove condition" sends an explicit null clear for the whole condition', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(seededTokens())),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    // Behind an inline confirm: the trigger reveals a Confirm/Cancel prompt in place.
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Remove condition' }));
    await user.click(screen.getByRole('button', { name: 'Yes, remove condition' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith(
        'alice',
        expect.objectContaining({ condition: null }),
      );
    });
  });

  it('a plain emptied condition textarea preserves the saved condition (no null clear)', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(seededTokens())),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    // Emptying the textarea alone is NOT a delete — the field is omitted, not nulled.
    await user.clear(screen.getByRole('textbox', { name: 'Condition' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('condition');
  });

  it('"Clear policy data" sends an explicit policy_data null clear', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(seededTokens())),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Clear policy data' }));
    await user.click(screen.getByRole('button', { name: 'Yes, clear policy data' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith(
        'alice',
        expect.objectContaining({ policy_data: null }),
      );
    });
  });

  it('removing all policy_data rows without the explicit clear preserves the saved value', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(seededTokens())),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));

    // Emptying the editor rows is NOT a delete — policy_data is omitted, not nulled.
    await clickWhenInteractable(
      user,
      screen.getByRole('button', { name: 'Remove Policy data row 1' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('policy_data');
  });

  it('omits untouched policy_data, so the save keeps what is stored', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const policySeed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: { limit: '7' },
        condition: null,
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(policySeed)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Touch ONLY the description; the policy-data editor stays pristine.
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('policy_data');
  });

  it('keeps the stored value of a policy_data row when only another row is edited', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const seed = seededTokens().map((key) => ({ ...key, policy_data: { level: '7', team: 'x' } }));
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(seed)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    await user.type(screen.getByLabelText('Policy data value 2'), 'y');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith('alice', {
        description: 'Alice key',
        policy_data: { level: '7', team: 'xy' },
      });
    });
  });

  /** Opens the edit dialog of a minted key whose `policy_data` holds the server's claims and `own`. */
  async function openMinted(own: Record<string, unknown>) {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const minted: TokensPayload = [
      {
        principal: { user_id: 'root', kind: 'human', display_name: 'Root' },
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {
          ...own,
          key_fingerprint: '0f8b4c1d2e3a4b5c8d9e0f1a2b3c4d5e',
          owner_user_id: 'root',
          disabled: false,
        },
        condition: null,
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(minted)) }),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit key alice' }));
    const saved = async (): Promise<unknown> => {
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(editApiKey).toHaveBeenCalledOnce();
      });
      return editApiKey.mock.calls[0]?.[1];
    };
    return { user, saved };
  }

  it('shows a stored text that reads as a number in quotes, and keeps it text when edited', async () => {
    const { user, saved } = await openMinted({ level: '7', limit: 7 });
    const level = screen.getByLabelText('Policy data value 1');
    expect(level).toHaveValue('"7"');
    expect(screen.getByLabelText('Policy data value 2')).toHaveValue('7');
    await user.type(level, '8', { initialSelectionStart: 1, initialSelectionEnd: 2 });
    expect(level).toHaveValue('"8"');
    expect(await saved()).toEqual({
      description: 'Alice key',
      policy_data: { level: '8', limit: 7 },
    });
  });

  it('sends the name of a policy_data row nobody edited as it is stored, blank or spaced', async () => {
    const { user, saved } = await openMinted({ ' a': 1, a: 2, '': 3, b: 'x' });
    await user.type(screen.getByLabelText('Policy data value 4'), 'y');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await saved()).toEqual({
      description: 'Alice key',
      policy_data: { ' a': 1, a: 2, '': 3, b: 'xy' },
    });
  });

  it("shows and sends a minted key's own policy values, never the claims the server owns", async () => {
    const { user, saved } = await openMinted({ level: 5, team: 'x' });
    expect(
      screen.getAllByLabelText(/^Policy data key/).map((key) => (key as HTMLInputElement).value),
    ).toEqual(['level', 'team']);
    await user.click(screen.getByRole('button', { name: 'Remove Policy data row 2' }));
    expect(screen.queryByText(POLICY_DATA_KEPT)).not.toBeInTheDocument();
    expect(await saved()).toEqual({ description: 'Alice key', policy_data: { level: 5 } });
  });

  it("says a minted key's policy data is kept once its last own row is removed", async () => {
    const { user, saved } = await openMinted({ level: 5 });
    await user.click(screen.getByRole('button', { name: 'Remove Policy data row 1' }));
    expect(screen.getByText(POLICY_DATA_KEPT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear policy data' })).toBeInTheDocument();
    expect(await saved()).toEqual({ description: 'Alice key' });
  });

  it('offers a minted key with no policy value of its own nothing to clear or keep', async () => {
    const { user } = await openMinted({});
    expect(screen.queryByLabelText(/^Policy data key/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Policy data row' }));
    expect(screen.queryByText(POLICY_DATA_KEPT)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear policy data' })).not.toBeInTheDocument();
  });

  it('omits an untouched stored-template condition on a description-only save', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const templateSeed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
        condition: { id: 'ac_tier', kwargs: { min: '7' } },
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(templateSeed)),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Touch ONLY the description; the kwargs editor stays pristine.
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    // The condition is OMITTED, so the PATCH preserves the stored { id, kwargs } byte
    // for byte — its string "7" is never re-serialized into the number 7.
    expect(body).not.toHaveProperty('condition');
  });

  it('omits an untouched inline condition (no whitespace normalization)', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    // A stored condition carrying surrounding whitespace: a pristine save (only the
    // description changed) must NOT trim it into a changed body + phantom version.
    const seed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
        condition: { content: '  .policy.limit > 0  ' },
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(seed)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Touch ONLY the description; the condition textarea stays pristine.
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    // The condition is OMITTED, so the PATCH preserves the stored whitespace verbatim —
    // a save that never touched the condition cannot normalize it into a phantom version.
    expect(body).not.toHaveProperty('condition');
  });

  it('preserves an inline condition AND its stored kwargs on a pristine save', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    // An INLINE condition can be Jinja-templated and legitimately carry render kwargs.
    // A description-only save must OMIT the whole condition (the PATCH preserves the
    // stored content and its kwargs) — re-serializing would risk a phantom version.
    const seed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
        condition: { content: '.policy.limit > {{ min }}', kwargs: { min: '7' } },
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(seed)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Touch ONLY the description; the condition textarea stays pristine.
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    // The whole condition is OMITTED, so the PATCH preserves the stored inline content
    // AND its render kwargs byte for byte — no phantom version, no lost variables.
    expect(body).not.toHaveProperty('condition');
  });

  it('omits a pristine stored-template condition that carries no kwargs', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    // A stored-template condition with no kwargs: a description-only save must OMIT the
    // whole condition (the PATCH preserves it) rather than re-send a re-serialized copy.
    const seed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
        condition: { id: 'ac_tier' },
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({ editApiKey, listTokensPayload: vi.fn(() => Promise.resolve(seed)) }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // Touch ONLY the description; the (empty) kwargs editor stays pristine.
    const desc = screen.getByLabelText('Description');
    await user.clear(desc);
    await user.type(desc, 'Alice v2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body).not.toHaveProperty('condition');
  });

  it('switching a seeded stored-template condition to inline keeps the shared render kwargs', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    const templateSeed: TokensPayload = [
      {
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
        condition: { id: 'ac_tier', kwargs: { min: '7' } },
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="public" />, {
      client: baseStub({
        editApiKey,
        listTokensPayload: vi.fn(() => Promise.resolve(templateSeed)),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    // The source toggle is NAMED so a reader entering it hears what the choice is for.
    expect(screen.getByRole('radiogroup')).toHaveAccessibleName('Condition source');
    // Switch to inline mode and author an inline condition; the render kwargs are shared
    // across both sources, so they ride with the now-inline content.
    await user.click(screen.getByRole('radio', { name: 'Inline text' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.policy.limit > 0');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalled();
    });
    const body = editApiKey.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body.condition).toEqual({ content: '.policy.limit > 0', kwargs: { min: '7' } });
  });

  it('keeps a real scope named "public" when the operator renamed the public marker', async () => {
    const user = userEvent.setup({ delay: null });
    const editApiKey = vi.fn().mockResolvedValue({ user_id: 'alice', updated: true });
    // The deployment's public marker is `open`, so `public` is an ordinary scope a key can hold.
    const renamedMarkerScopes = {
      'https://a.com': 'admin',
      'https://c.com': 'public',
      'https://pub': 'open',
    };
    const holdsPublicScope: TokensPayload = [
      {
        condition: null,
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin', 'public', 'open'],
        policy_data: {},
      },
    ];
    renderTab(<ApiKeysTab onOwed={vi.fn()} lineEnds={unheldLineEnds} publicId="open" />, {
      client: baseStub({
        editApiKey,
        listScopes: vi.fn(() => Promise.resolve(renamedMarkerScopes)),
        listTokensPayload: vi.fn(() => Promise.resolve(holdsPublicScope)),
      }),
    });

    await screen.findByText('alice');
    await user.click(screen.getByRole('button', { name: 'Edit key alice' }));
    expect(screen.getByRole('checkbox', { name: 'public' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'open' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    // The served marker `open` is never sent back as a scope; the real `public` scope survives.
    await waitFor(() => {
      expect(editApiKey).toHaveBeenCalledWith('alice', {
        description: 'Alice key',
        scopes: ['public'],
      });
    });
  });
});
