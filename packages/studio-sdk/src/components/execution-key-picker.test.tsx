/**
 * The execution-key picker driven with a stub query and a binding: what each binding
 * renders, the read states, the session's own identity offered as a choice, the
 * unlisted row with its comparison lines, the Field error rule (the host's error shows
 * under the field whatever it renders).
 */
import type { TokensPayload } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ExecutionKeyBinding, OwnIdentity } from '../hooks/useCapabilities';
import {
  canHoldExecutionKey,
  ExecutionKeyPicker,
  type ExecutionKeyQuery,
  type RunsAsRecordKind,
} from './execution-key-picker';
import { renderInRefreshBoundary, stubQuery } from './test-picker-reads';

const KEY_ERROR = 'a route needs a key to run as: set runs_as';
const FORBIDDEN_NOTE =
  'This session cannot list api keys. Picking one needs read access to GET /api/auth/tokens-payload; ask an administrator to grant it.';
const KEY_EMPTY_NOTE =
  'No api keys of yours are listed. Mint one on the settings API-keys tab to run as a narrower key.';
const ACCOUNT_EMPTY_NOTE =
  'No api keys of yours are listed. You are signed in as an account, not an api key, so your own identity cannot be picked here. Mint a key on the settings API-keys tab first.';

function apiKey(overrides: Partial<TokensPayload[number]> = {}): TokensPayload[number] {
  return {
    user_id: 'svc-events',
    description: 'events service key',
    scopes: [],
    policy_data: { key_fingerprint: 'fp-events', owner_user_id: 'p-me' },
    condition: null,
    principal: null,
    orphaned: false,
    ...overrides,
  };
}

const query = (overrides: Partial<ExecutionKeyQuery>): ExecutionKeyQuery => stubQuery(overrides);

const loaded = (keys: TokensPayload): ExecutionKeyQuery => query({ data: keys });
const pending = (): ExecutionKeyQuery => query({ isPending: true });
const forbidden = (): ExecutionKeyQuery => query({ isError: true, error: { status: 403 } });
const failed = (): ExecutionKeyQuery =>
  query({ isError: true, error: Object.assign(new Error('keys boom'), { status: 500 }) });

function checked(own: Partial<OwnIdentity> = {}): ExecutionKeyBinding {
  return {
    mode: 'checked',
    own: { userId: 'me', principal: 'p-me', kind: 'key', ...own },
  };
}
const ACCOUNT = checked({ kind: 'account' });
const UNCHECKED: ExecutionKeyBinding = { mode: 'unchecked' };
const PENDING: ExecutionKeyBinding = { mode: 'pending' };

function renderPicker(
  q: ExecutionKeyQuery,
  binding: ExecutionKeyBinding,
  value = '',
  extra: {
    readonly recordKind?: RunsAsRecordKind;
    readonly error?: string;
    readonly optional?: boolean;
  } = { error: KEY_ERROR },
) {
  const onValueChange = vi.fn();
  const view = renderInRefreshBoundary(
    <ExecutionKeyPicker
      query={q}
      binding={binding}
      value={value}
      onValueChange={onValueChange}
      recordKind="schedule"
      {...extra}
    />,
  );
  return { onValueChange, ...view };
}

async function optionLabels(): Promise<(string | null)[]> {
  await userEvent.setup().click(screen.getByRole('combobox', { name: /Runs as/ }));
  return screen.getAllByRole('option').map((option) => option.textContent);
}

function describedTexts(element: HTMLElement): string[] {
  return (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent ?? '');
}

describe('ExecutionKeyPicker — a failed re-read', () => {
  it("keeps the keys listed and says it on its host's line", () => {
    renderPicker(
      query({
        data: [apiKey()],
        isError: true,
        error: Object.assign(new Error('keys boom'), { status: 500 }),
      }),
      ACCOUNT,
    );
    expect(screen.getByRole('combobox', { name: /Runs as/ })).toBeEnabled();
    expect(screen.getByText('Could not refresh this form: keys boom')).toBeInTheDocument();
  });
});

describe('ExecutionKeyPicker — binding', () => {
  it('unchecked renders nothing over any query', () => {
    for (const q of [loaded([apiKey()]), pending(), failed(), loaded([])]) {
      const { container, unmount } = renderPicker(q, UNCHECKED);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('pending renders the disabled "Loading keys…" Select over a loaded list', () => {
    renderPicker(loaded([apiKey()]), PENDING);
    const combobox = screen.getByRole('combobox', { name: /Runs as/ });
    expect(combobox).toBeDisabled();
    expect(combobox).toHaveTextContent('Loading keys…');
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('keeps the same control when the binding resolves, enabling it in place', () => {
    const { rerender } = renderPicker(loaded([apiKey()]), PENDING);
    const combobox = screen.getByRole('combobox', { name: /Runs as/ });
    rerender(
      <ExecutionKeyPicker
        query={loaded([apiKey()])}
        binding={ACCOUNT}
        value=""
        onValueChange={vi.fn()}
        recordKind="schedule"
      />,
    );
    expect(combobox).toBeInTheDocument();
    expect(combobox).toBeEnabled();
    expect(combobox).toHaveTextContent('Select a key');
  });

  it('names the record it binds in the line under "Runs as"', () => {
    const { unmount } = renderPicker(loaded([apiKey()]), ACCOUNT, '', {
      recordKind: 'trigger link',
    });
    expect(
      screen.getByText('The key this trigger link fires as; one of your keys.'),
    ).toBeInTheDocument();
    unmount();
    renderPicker(loaded([apiKey()]), ACCOUNT);
    expect(
      screen.getByText('The key this schedule fires as; one of your keys.'),
    ).toBeInTheDocument();
  });
});

describe('ExecutionKeyPicker — read states (account session)', () => {
  it('lists the pickable keys and shows the error while the list is healthy', () => {
    renderPicker(loaded([apiKey()]), ACCOUNT);
    expect(screen.getByRole('combobox', { name: /Runs as/ })).toBeInTheDocument();
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('over an empty list: the account note, no own-identity option, and the error', () => {
    renderPicker(loaded([]), ACCOUNT);
    expect(screen.getByRole('status')).toHaveTextContent(ACCOUNT_EMPTY_NOTE);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('a failed list shows the ErrorState with Retry, and the error', () => {
    renderPicker(failed(), ACCOUNT);
    expect(screen.getByText('keys boom')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument();
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('a 403: the no-grant note, no Retry, no Select, and the error', () => {
    renderPicker(forbidden(), ACCOUNT);
    expect(screen.getByRole('status')).toHaveTextContent(FORBIDDEN_NOTE);
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('no own-identity option over a list', async () => {
    renderPicker(loaded([apiKey()]), ACCOUNT);
    expect(await optionLabels()).toEqual(['svc-events — events service key · fp-events']);
  });
});

describe('ExecutionKeyPicker — a key session’s own identity', () => {
  it('over [] the own identity is the sole option, with the key note in place of the empty note', async () => {
    const { onValueChange } = renderPicker(loaded([]), checked());
    expect(screen.getByRole('status')).toHaveTextContent(KEY_EMPTY_NOTE);
    expect(screen.queryByText(ACCOUNT_EMPTY_NOTE)).toBeNull();
    expect(await optionLabels()).toEqual(["me — this session's identity"]);
    await userEvent
      .setup()
      .click(screen.getByRole('option', { name: "me — this session's identity" }));
    expect(onValueChange).toHaveBeenCalledWith('me');
  });

  it('selected, it shows the own-identity line in the control description', () => {
    renderPicker(loaded([]), checked(), 'me');
    const line = "This runs as this session's own identity, me, with its live grants.";
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(describedTexts(screen.getByRole('combobox', { name: /Runs as/ }))).toContain(line);
    expect(screen.queryByText(/not a listed key/)).toBeNull();
  });

  it('over a list holding the identity the option appears once, with the key’s own label', async () => {
    renderPicker(loaded([apiKey({ user_id: 'me', description: 'mine' })]), checked());
    const labels = await optionLabels();
    expect(labels).toHaveLength(1);
    expect(labels[0]).toMatch(/^me — mine/);
  });

  it('under a 403 it sits beside the stored value, below the no-grant note', async () => {
    renderPicker(forbidden(), checked(), 'svc-x');
    expect(screen.getByRole('status')).toHaveTextContent(FORBIDDEN_NOTE);
    expect(await optionLabels()).toEqual(['svc-x', "me — this session's identity"]);
  });

  it('not while pending and not on a 500', async () => {
    const { unmount } = renderPicker(pending(), checked());
    expect(screen.getByRole('combobox', { name: /Runs as/ })).toBeDisabled();
    unmount();
    renderPicker(failed(), checked());
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('keys boom')).toBeInTheDocument();
  });
});

describe('ExecutionKeyPicker — the Field error rule', () => {
  it.each([
    ['[]', loaded([])],
    ['a 403', forbidden()],
  ])('a key session over %s shows the error under the Select, in its description', (_, q) => {
    renderPicker(q, checked());
    const combobox = screen.getByRole('combobox', { name: 'Runs as' });
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
    expect(describedTexts(combobox)).toContain(KEY_ERROR);
    expect(screen.queryByRole('group', { name: /Runs as/ })).toBeNull();
  });

  it.each([
    ['[]', loaded([])],
    ['a 403', forbidden()],
  ])('an account session over %s shows the error in the field, beside its note', (_, q) => {
    renderPicker(q, ACCOUNT);
    expect(screen.getByRole('group', { name: /Runs as/ })).toHaveAccessibleDescription(
      expect.stringContaining(KEY_ERROR) as string,
    );
  });

  it.each([
    ['[]', loaded([])],
    ['a 403', forbidden()],
  ])('a stored value over %s shows the error under the Select', (_, q) => {
    renderPicker(q, ACCOUNT, 'svc-x');
    expect(screen.getByRole('combobox', { name: 'Runs as' })).toBeInTheDocument();
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });

  it('the pending Select shows it, and so does a 500', () => {
    const { unmount } = renderPicker(pending(), checked());
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
    unmount();
    renderPicker(failed(), checked());
    expect(screen.getByText(KEY_ERROR)).toBeInTheDocument();
  });
});

describe("ExecutionKeyPicker — the caller's own keys", () => {
  const MINE = apiKey({
    user_id: 'svc-mine',
    description: 'mine',
    policy_data: { key_fingerprint: 'fp-mine', owner_user_id: 'p-me' },
  });
  const THEIRS = apiKey({
    user_id: 'svc-theirs',
    description: 'theirs',
    policy_data: { key_fingerprint: 'fp-theirs', owner_user_id: 'p-other' },
  });

  it("offers the keys the caller's principal holds out of a list of every owner's, as an administrator reads it", async () => {
    renderPicker(loaded([THEIRS, MINE]), ACCOUNT);
    expect(await optionLabels()).toEqual(['svc-mine — mine · fp-mine']);
  });

  it("reads a list of other owners' keys alone as no keys of the caller's", () => {
    renderPicker(loaded([THEIRS]), ACCOUNT);
    expect(screen.getByText(ACCOUNT_EMPTY_NOTE)).toBeInTheDocument();
    expect(canHoldExecutionKey(loaded([THEIRS]), checked({ kind: 'account' }), '')).toBe(false);
  });
});

describe('ExecutionKeyPicker — an unlisted stored key', () => {
  const LIST = [apiKey({ user_id: 'svc-a', description: 'a' })];

  it.each([
    [
      'key',
      checked({ userId: 'alice' }),
      'svc-x is not a listed key. The server accepts an unlisted key only when it is your own identity; any other value is refused on save.',
      "svc-x is not this session's identity (alice), so the server will refuse it on save.",
    ],
    [
      'account',
      checked({ userId: 'alice', kind: 'account' }),
      'svc-x is not a listed key. The server accepts only an api key you own; any other value is refused on save.',
      "svc-x is not this session's identity (alice), so the server will refuse it on save.",
    ],
  ])(
    '%s: the flagged first option, the unlisted line and the identity line',
    async (_, binding, hint, note) => {
      renderPicker(loaded(LIST), binding, 'svc-x');
      const combobox = screen.getByRole('combobox', { name: 'Runs as' });
      expect(combobox).toHaveTextContent('svc-x (not a listed key)');
      expect(combobox).toBeEnabled();
      const hintLine = screen.getByText(hint, { exact: false });
      expect(within(hintLine).getByText('not a listed key')).toBeInTheDocument();
      const noteLine = screen.getByRole('status');
      expect(noteLine).toHaveTextContent(`not your identity ${note}`);
      const described = describedTexts(combobox);
      expect(described[0]).toBe(`not a listed key ${hint}`);
      expect(described[1]).toBe(`not your identity ${note}`);
      expect((await optionLabels())[0]).toBe('svc-x (not a listed key)');
    },
  );

  it('an account session’s own account: the badge "not an api key" and its line', () => {
    renderPicker(loaded(LIST), checked({ userId: 'alice', kind: 'account' }), 'alice');
    expect(screen.getByRole('status')).toHaveTextContent(
      "not an api key alice is this session's account, not an api key, so the server will refuse it on save.",
    );
  });

  it('a key session’s own identity is the offered choice, with neither line', () => {
    renderPicker(loaded(LIST), checked({ userId: 'alice' }), 'alice');
    expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveTextContent(
      "alice — this session's identity",
    );
    expect(screen.queryByText(/not a listed key/)).toBeNull();
    expect(screen.queryByText(/not your identity/)).toBeNull();
  });

  it('an empty list with a stored key: the flagged sole option beside the empty note', async () => {
    renderPicker(loaded([]), ACCOUNT, 'svc-x');
    expect(screen.getByText(ACCOUNT_EMPTY_NOTE)).toBeInTheDocument();
    expect(await optionLabels()).toEqual(['svc-x (not a listed key)']);
  });

  it('no line for a listed value, while pending, on a 403 or another error', () => {
    const cases: [ExecutionKeyQuery, string][] = [
      [loaded(LIST), 'svc-a'],
      [pending(), 'svc-x'],
      [forbidden(), 'svc-x'],
      [failed(), 'svc-x'],
    ];
    for (const [q, value] of cases) {
      const { unmount } = renderPicker(q, checked({ userId: 'alice' }), value);
      expect(screen.queryByText(/not a listed key/)).toBeNull();
      expect(screen.queryByText(/not your identity/)).toBeNull();
      unmount();
    }
  });
});

describe('ExecutionKeyPicker — a record that may run as no key', () => {
  const OPTIONAL = { optional: true, recordKind: 'connector' } as const;

  it('opens on None and lists the keys after it', async () => {
    renderPicker(loaded([apiKey()]), ACCOUNT, '', OPTIONAL);
    const select = screen.getByRole('combobox', { name: 'Runs as' });
    expect(select).toHaveTextContent('None');
    expect(select).toHaveAccessibleDescription(
      'The key this connector fires as; one of your keys.',
    );
    expect(await optionLabels()).toEqual(['None', 'svc-events — events service key · fp-events']);
  });

  it('offers None to an account with no key, and answers it as the empty value', async () => {
    const { onValueChange } = renderPicker(loaded([]), ACCOUNT, 'svc-x', OPTIONAL);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /Runs as/ }));
    await user.click(screen.getByRole('option', { name: 'None' }));
    expect(onValueChange).toHaveBeenCalledWith('');
  });

  it('offers None to an account with an empty list and nothing stored', () => {
    renderPicker(loaded([]), ACCOUNT, '', OPTIONAL);
    expect(screen.getByRole('combobox', { name: /Runs as/ })).toHaveTextContent('None');
  });
});

describe('ExecutionKeyPicker — a publication', () => {
  const PUBLICATION = { optional: true, recordKind: 'publication' } as const;

  it('opens on the account and lists the keys after it', async () => {
    renderPicker(loaded([apiKey()]), ACCOUNT, '', PUBLICATION);
    const select = screen.getByRole('combobox', { name: 'Runs as' });
    expect(select).toHaveTextContent('You (your account)');
    expect(select).toHaveAccessibleDescription(
      "Visitors' calls run as you. Pick a key of yours to run them under its grants instead.",
    );
    expect(await optionLabels()).toEqual([
      'You (your account)',
      'svc-events — events service key · fp-events',
    ]);
  });

  it('answers the account as the empty value', async () => {
    const { onValueChange } = renderPicker(loaded([apiKey()]), ACCOUNT, 'svc-events', PUBLICATION);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Runs as' }));
    await user.click(screen.getByRole('option', { name: 'You (your account)' }));
    expect(onValueChange).toHaveBeenCalledWith('');
  });

  it('tells an account with no key where to mint one, never that it needs one', () => {
    renderPicker(loaded([]), ACCOUNT, '', PUBLICATION);
    expect(screen.getByText(KEY_EMPTY_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(ACCOUNT_EMPTY_NOTE)).toBeNull();
  });
});

describe('canHoldExecutionKey', () => {
  const lists = [pending(), failed(), forbidden(), loaded([]), loaded([apiKey()])];

  it('unchecked is true over any list; pending is false over any list', () => {
    for (const q of lists) {
      expect(canHoldExecutionKey(q, UNCHECKED, '')).toBe(true);
      expect(canHoldExecutionKey(q, PENDING, 'svc-x')).toBe(false);
    }
  });

  it('checked: an empty list is true for a key session and false for an account', () => {
    expect(canHoldExecutionKey(loaded([]), checked(), '')).toBe(true);
    expect(canHoldExecutionKey(loaded([]), ACCOUNT, '')).toBe(false);
    expect(canHoldExecutionKey(loaded([]), ACCOUNT, 'svc-x')).toBe(true);
  });

  it('checked: a pending or failed list stays false whatever the value', () => {
    for (const binding of [checked(), ACCOUNT]) {
      for (const value of ['', 'svc-x']) {
        expect(canHoldExecutionKey(pending(), binding, value)).toBe(false);
        expect(canHoldExecutionKey(failed(), binding, value)).toBe(false);
      }
    }
  });

  it('checked: a 403 is true for a key session, and for an account only with a value', () => {
    expect(canHoldExecutionKey(forbidden(), checked(), '')).toBe(true);
    expect(canHoldExecutionKey(forbidden(), ACCOUNT, '')).toBe(false);
    expect(canHoldExecutionKey(forbidden(), ACCOUNT, 'svc-x')).toBe(true);
  });

  it('checked: a listed key is true', () => {
    expect(canHoldExecutionKey(loaded([apiKey()]), ACCOUNT, '')).toBe(true);
  });
});
