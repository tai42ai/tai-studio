import type { PrincipalEnd, ReferenceHolder } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  AccountEndChoice,
  type AccountEndQuery,
  accountEndSettled,
  type OwnedChoice,
} from './account-end-choice';
import { pendingRead, stubQuery } from './test-picker-reads';

const holder = (kind: string, name: string, summary: string): ReferenceHolder => ({
  kind,
  name,
  summary,
  tag: `${kind}s`,
  locator: {},
  owned_kind: null,
});

const END: PrincipalEnd = {
  owns: [
    { kind: 'presets', noun: 'presets', names: ['daily', 'weekly'] },
    { kind: 'agents', noun: 'agents', names: ['writer'] },
  ],
  used_by_others: [
    {
      kind: 'presets',
      noun: 'preset',
      name: 'daily',
      holders: [
        holder('hook', 'nightly', "hook 'nightly' runs 'daily'"),
        holder('schedule', 'morning', "schedule 'morning' runs 'daily'"),
      ],
    },
  ],
};

const NOTHING: PrincipalEnd = { owns: [], used_by_others: [] };

const LOSSES =
  'Their sessions end; their keys and private connections go; their command sandbox and its disks go.';

function renderEnd(end: AccountEndQuery, choice: OwnedChoice | null = null) {
  const onChoose = vi.fn();
  render(<AccountEndChoice end={end} choice={choice} onChoose={onChoose} />);
  return { onChoose };
}

describe('AccountEndChoice', () => {
  it('says it is reading until the end is read', () => {
    renderEnd(stubQuery<PrincipalEnd>(pendingRead));
    expect(screen.getByRole('status')).toHaveTextContent('Reading what they own…');
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it("shows a failed read's text, and Retry reads again", async () => {
    const end = stubQuery<PrincipalEnd>({ isError: true, error: new Error('bad gateway') });
    renderEnd(end);
    expect(screen.getByRole('alert')).toHaveTextContent('bad gateway');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(end.refetch).toHaveBeenCalledTimes(1);
  });

  it('counts what is owned per kind, and lists each thing others use with its holders', () => {
    renderEnd(stubQuery({ data: END }));
    expect(screen.getByText('Owns 2 presets')).toBeInTheDocument();
    expect(screen.getByText('Owns 1 agents')).toBeInTheDocument();
    const used = within(screen.getByRole('list', { name: 'Used by others' }));
    expect(used.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      "preset daily — hook 'nightly' runs 'daily', schedule 'morning' runs 'daily'",
    ]);
    expect(screen.getByText(LOSSES)).toBeInTheDocument();
  });

  it('opens with neither choice picked and tells the host the one picked', async () => {
    const { onChoose } = renderEnd(stubQuery({ data: END }));
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Keep them as mine' }));
    await user.click(
      screen.getByRole('radio', {
        name: 'Delete them — Everything that uses them fails from now on.',
      }),
    );
    expect(onChoose.mock.calls).toEqual([['keep'], ['delete']]);
  });

  it('asks nothing of an account that owns nothing', () => {
    renderEnd(stubQuery({ data: NOTHING }));
    expect(screen.getByText('Owns nothing.')).toBeInTheDocument();
    expect(screen.getByText('Nothing of theirs is used by others.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText(LOSSES)).toBeInTheDocument();
  });
});

describe('accountEndSettled', () => {
  it.each([
    { when: 'the read is out', end: stubQuery<PrincipalEnd>(pendingRead), choice: null, is: false },
    {
      when: 'the read failed',
      end: stubQuery<PrincipalEnd>({ isError: true, error: new Error('bad gateway') }),
      choice: null,
      is: false,
    },
    { when: 'a due choice is open', end: stubQuery({ data: END }), choice: null, is: false },
    { when: 'the choice is picked', end: stubQuery({ data: END }), choice: 'keep', is: true },
    { when: 'nothing is owned', end: stubQuery({ data: NOTHING }), choice: null, is: true },
  ] as const)('is $is where $when', ({ end, choice, is }) => {
    expect(accountEndSettled(end, choice)).toBe(is);
  });
});
