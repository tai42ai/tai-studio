/**
 * The timeline: the row of every event, each control shown and hidden, the loading rows, the
 * foot, and the region that follows its tail.
 */
import type { ParsedSessionEvent, SseFrame } from '@tai42/api-client';
import { flushResizeObserversFor } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeSession, renderWithProviders } from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents, replayedTimeline } from '../fold';
import { sessionFrame } from '../fold/test-utils';
import type { RowControls } from './row-controls';
import { Timeline, type TimelineProps } from './Timeline';

const NO_CONTROLS: RowControls = { rewindPending: false, closePending: false };

const propsOver = (
  events: readonly ParsedSessionEvent[],
  overrides: Partial<TimelineProps> = {},
): TimelineProps => ({
  rows: foldSessionEvents(EMPTY_TIMELINE, events).rows,
  connection: { state: 'live' },
  opening: false,
  controls: NO_CONTROLS,
  acts: new Map(),
  shownCards: new Set(),
  expiryWords: ({ cause }) => `words of ${cause}`,
  ...overrides,
});

function renderTimeline(
  events: readonly ParsedSessionEvent[],
  overrides: Partial<TimelineProps> = {},
) {
  const view = renderWithProviders(<Timeline {...propsOver(events, overrides)} />, { client: {} });
  return {
    ...view,
    user: userEvent.setup(),
    show: (next: readonly ParsedSessionEvent[], changed: Partial<TimelineProps> = {}) => {
      view.rerender(<Timeline {...propsOver(next, changed)} />);
    },
  };
}

function present(found: Element | null): Element {
  if (found === null) throw new Error('not on screen');
  return found;
}
const text = () => document.body.textContent;
const badge = (words: string) => screen.getByText(words, { selector: '.tai-badge' });

const { compute: _compute, ...openedRecord } = makeSession();

const turnStarted = (turn: number) =>
  sessionFrame('turn.started', { input_id: `in-${String(turn)}` }, { turn });
const input = (
  overrides: Partial<{ text: string | null; attachments: string[]; door: string }> = {},
) => ({ input_id: 'in-1', text: 'hello', attachments: [], door: 'api:sessions', ...overrides });

describe('the lines of the session itself', () => {
  it.each([
    [sessionFrame('session.opened', openedRecord), 'Session opened'],
    [sessionFrame('session.agent_version', { from: 2, to: 3 }), 'Moved to v3 from v2'],
    [sessionFrame('session.asleep', {}), 'Sandbox asleep'],
    [sessionFrame('session.woke', {}), 'Sandbox awake'],
    [sessionFrame('session.closed', { by: 'alice', forced: false }), 'Closed by alice'],
    [sessionFrame('session.closed', { by: 'alice', forced: true }), 'Closed by alice with force'],
    [
      sessionFrame('session.rewound', { turn: 2, files_restored: true }),
      'Rewound to before turn 2 · files restored to that point',
    ],
    [
      sessionFrame('session.rewound', { turn: 2, files_restored: false }),
      'Rewound to before turn 2 · files left as they were',
    ],
    [
      sessionFrame('turn.ended', { stopped: false, duration_ms: 1200 }, { turn: 1 }),
      'Turn 1 ended · 1.2s',
    ],
    [
      sessionFrame(
        'turn.ended',
        { stopped: true, cause: 'ask expired', duration_ms: 340 },
        { turn: 1 },
      ),
      'Turn 1 ended · 340ms · stopped · ask expired',
    ],
  ])('%# reads its words', (frame, words) => {
    renderTimeline([frame]);
    expect(screen.getByText(words)).toBeVisible();
  });

  it('says an expiry in the warning ink, with the cause in the words it is given', () => {
    renderTimeline([
      sessionFrame('session.expired', { expires_at: '2026-12-02T09:00:00Z', cause: 'lifetime' }),
    ]);
    const line = screen.getByText(/^Expired .*2026.*: words of lifetime$/);
    expect(line.parentElement).toHaveClass('tai-status-warn');
  });

  it('lets a raise of the cause words out', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const expired = sessionFrame('session.expired', {
      expires_at: '2026-12-02T09:00:00Z',
      cause: 'lifetime',
    });
    expect(() =>
      renderTimeline([expired], {
        expiryWords: () => {
          throw new Error('no words');
        },
      }),
    ).toThrow('no words');
    quiet.mockRestore();
  });

  it('links a fork to the new session, from a turn or as it stood', async () => {
    const { user, navigate } = renderTimeline([
      sessionFrame('session.forked', { session: 'ses-2', turn: 4 }),
      sessionFrame('session.forked', { session: 'ses-3', turn: null }),
    ]);
    expect(text()).toContain('Forked into session ses-2 from before turn 4');
    expect(text()).toContain('Forked into session ses-3 as it stood');
    await user.click(screen.getByRole('link', { name: 'ses-2' }));
    expect(navigate).toHaveBeenCalledWith('agents', { tab: 'sessions', session: 'ses-2' });
  });

  it('names each tool added and each removed', () => {
    renderTimeline([sessionFrame('tools.changed', { added: ['search'], removed: ['fetch'] })]);
    expect(screen.getByText('Tools changed')).toBeVisible();
    expect(badge('search')).toHaveAttribute('data-variant', 'success');
    expect(badge('−fetch')).toHaveAttribute('data-variant', 'neutral');
  });

  it('opens a replayed history on its own line', () => {
    const { rows } = foldSessionEvents(replayedTimeline(EMPTY_TIMELINE), [
      sessionFrame('session.asleep', {}),
    ]);
    renderTimeline([], { rows });
    expect(text()).toMatch(/^The history was replayed from the start\.Sandbox asleep/);
  });
});

describe('the failures', () => {
  it('says a failed session with its code after it', () => {
    renderTimeline([sessionFrame('session.failed', { code: 'start_failed', message: 'no image' })]);
    expect(screen.getByRole('alert')).toHaveTextContent('Session failed: no image');
    expect(screen.getByText('start_failed')).toHaveClass('tai-mono');
  });

  it('says a failed engine shutdown by its cause, with no control', () => {
    renderTimeline([sessionFrame('kind.shutdown_failed', { cause: 'it hung' })]);
    expect(screen.getByRole('alert')).toHaveTextContent('Engine shutdown failed: it hung');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no act on an error whose code names none', () => {
    renderTimeline([sessionFrame('error', { code: 'sleep_failed', message: 'busy' })], {
      controls: { ...NO_CONTROLS, forceClose: vi.fn() },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('sleep_failed: busy');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('leads an unresolved credential to the connectors', () => {
    renderTimeline([sessionFrame('error', { code: 'credential_unresolved', message: 'gone' })]);
    expect(screen.getByRole('link', { name: 'Open Connectors' })).toHaveAttribute(
      'href',
      '/connectors',
    );
  });

  it("marks a work's refused act as the work's", () => {
    renderTimeline([
      sessionFrame('error', { code: 'emit_refused', message: 'no' }, { turn: 2, work: 'w-1' }),
    ]);
    expect(screen.getByText('Work of turn 2')).toBeVisible();
  });
});

describe('"Close with force"', () => {
  const refused = [
    sessionFrame('session.asleep', {}),
    sessionFrame('error', { code: 'close_refused', message: 'a turn is running' }),
  ];
  const button = () => screen.getByRole('button', { name: 'Close with force' });

  it('asks for the close at its own row', async () => {
    const forceClose = vi.fn();
    const { user } = renderTimeline(refused, { controls: { ...NO_CONTROLS, forceClose } });
    expect(text()).toContain('close_refused: a turn is running');
    await user.click(button());
    expect(forceClose.mock.calls).toEqual([[1]]);
  });

  it('is gone, the row kept, once the state takes no close, and the focus stays inside', async () => {
    const { show } = renderTimeline(refused, {
      controls: { ...NO_CONTROLS, forceClose: vi.fn() },
    });
    button().focus();
    show(refused);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(text()).toContain('close_refused: a turn is running');
    await waitFor(() => {
      expect(document.body).not.toHaveFocus();
    });
  });

  it('is held while a close is pending: no press, the focus kept', async () => {
    const forceClose = vi.fn();
    const { user, show } = renderTimeline(refused, { controls: { ...NO_CONTROLS, forceClose } });
    button().focus();
    show(refused, { controls: { ...NO_CONTROLS, forceClose, closePending: true } });
    expect(button()).toHaveAttribute('aria-disabled', 'true');
    expect(button()).toHaveFocus();
    await user.click(button());
    await user.keyboard('{Enter}');
    expect(forceClose).not.toHaveBeenCalled();
    expect(button()).toHaveFocus();
  });

  it('keeps the focus through an accepted close until its control leaves, then returns it to the row', async () => {
    const controls = { ...NO_CONTROLS, forceClose: vi.fn(), closePending: true };
    const { show } = renderTimeline(refused, {
      controls,
      acts: new Map([[1, { state: 'pending' }]]),
    });
    screen.getByRole('button', { name: 'Closing…' }).focus();
    show(refused, { controls });
    expect(button()).toHaveAttribute('aria-disabled', 'true');
    expect(button()).not.toHaveAttribute('disabled');
    expect(button()).toHaveFocus();
    show(refused);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(document.body).not.toHaveFocus();
    });
    expect(document.activeElement).toContainElement(
      screen.getByText('close_refused: a turn is running'),
    );
  });

  it('says "Closing…" on itself while its request is in flight, and takes no second press', async () => {
    const forceClose = vi.fn();
    const { user } = renderTimeline(refused, {
      controls: { ...NO_CONTROLS, forceClose, closePending: true },
      acts: new Map([[1, { state: 'pending' }]]),
    });
    await user.click(screen.getByRole('button', { name: 'Closing…' }));
    expect(forceClose).not.toHaveBeenCalled();
  });

  it('shows its refusal under its row', () => {
    renderTimeline(refused, {
      controls: { ...NO_CONTROLS, forceClose: vi.fn() },
      acts: new Map([[1, { state: 'refused', error: new Error('409 try later') }]]),
    });
    expect(screen.getByText('409 try later')).toHaveClass('tai-status-err');
    expect(button()).not.toHaveAttribute('aria-disabled');
  });

  it('lets a raise of the act out', () => {
    const raised = new Error('not sent');
    const heard: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
      heard.push(event.error);
    };
    globalThis.addEventListener('error', onError);
    renderTimeline(refused, {
      controls: {
        ...NO_CONTROLS,
        forceClose: () => {
          throw raised;
        },
      },
    });
    fireEvent.click(button());
    globalThis.removeEventListener('error', onError);
    expect(heard).toEqual([raised]);
  });
});

describe('an input', () => {
  it('is the You row, on the accent tint, its line breaks kept', () => {
    renderTimeline([sessionFrame('input.received', input({ text: 'one\ntwo' }))]);
    expect(screen.getByText('You')).toHaveClass('tai-label');
    const body = screen.getByText(/one\s+two/);
    expect(body).toHaveStyle({ whiteSpace: 'pre-wrap' });
    expect(body.closest<HTMLElement>('.tai-card')?.style.background).toBe(
      'var(--tai-color-accent-tint)',
    );
    expect(document.querySelector('.tai-badge')).toBeNull();
  });

  it('counts its attachments and names another door', () => {
    renderTimeline([
      sessionFrame('input.received', input({ text: null, attachments: ['m-1'] })),
      sessionFrame('input.received', {
        ...input({ attachments: ['m-1', 'm-2'], door: 'relay' }),
        input_id: 'in-2',
      }),
    ]);
    expect(badge('1 attachment')).toBeVisible();
    expect(badge('2 attachments')).toBeVisible();
    expect(badge('via relay')).toBeVisible();
    expect(screen.queryByText('via api:sessions')).not.toBeInTheDocument();
  });

  it('wears "Queued" until a turn starts on it', () => {
    const queued = sessionFrame('input.queued', input());
    const { show } = renderTimeline([queued]);
    expect(badge('Queued')).toHaveAttribute('data-variant', 'neutral');
    show([queued, turnStarted(1)]);
    expect(screen.queryByText('Queued')).not.toBeInTheDocument();
  });

  it('wears the cause it was dropped for', () => {
    renderTimeline([sessionFrame('input.dropped', { ...input(), cause: 'key revoked' })]);
    expect(badge('Dropped: key revoked')).toHaveAttribute('data-variant', 'warning');
  });
});

describe("a turn's divider", () => {
  const forkName = { name: 'Fork from here' };
  const rewindName = { name: 'Rewind to here' };

  it.each([
    ['the turn of an input', { input_id: 'in-1' }, 'Turn 3'],
    [
      'an engine turn of a named kind',
      { origin: { source: 'engine', kind: 'wakeup' } },
      "Turn 3 · the agent's own (wakeup)",
    ],
    [
      'an engine turn of no named kind',
      { origin: { source: 'engine', kind: null } },
      "Turn 3 · the agent's own",
    ],
  ] as const)('labels %s', (_, data, words) => {
    renderTimeline([sessionFrame('turn.started', data, { turn: 3 })]);
    expect(text()).toBe(`${words}Live`);
  });

  it("completes an engine turn's kind at its end", () => {
    renderTimeline([
      sessionFrame('turn.started', { origin: { source: 'engine', kind: null } }, { turn: 3 }),
      sessionFrame(
        'turn.ended',
        { stopped: false, duration_ms: 5, origin: { source: 'engine', kind: 'wakeup' } },
        { turn: 3 },
      ),
    ]);
    expect(text()).toBe("Turn 3 · the agent's own (wakeup)Turn 3 ended · 5msLive");
  });

  it('asks for the fork and the rewind of its own turn, each described by its label', async () => {
    const controls = { ...NO_CONTROLS, forkFrom: vi.fn(), rewindTo: vi.fn() };
    const { user } = renderTimeline([turnStarted(1), turnStarted(2)], { controls });
    await user.click(screen.getByRole('button', { ...forkName, description: 'Turn 2' }));
    await user.click(screen.getByRole('button', { ...rewindName, description: 'Turn 1' }));
    expect(controls.forkFrom.mock.calls).toEqual([[2]]);
    expect(controls.rewindTo.mock.calls).toEqual([[1]]);
  });

  it('offers only the act the state takes', () => {
    const { show } = renderTimeline([turnStarted(1)], {
      controls: { ...NO_CONTROLS, forkFrom: vi.fn() },
    });
    expect(screen.getByRole('button', forkName)).toBeVisible();
    expect(screen.queryByRole('button', rewindName)).not.toBeInTheDocument();
    show([turnStarted(1)], { controls: { ...NO_CONTROLS, rewindTo: vi.fn() } });
    expect(screen.queryByRole('button', forkName)).not.toBeInTheDocument();
    expect(screen.getByRole('button', rewindName)).toBeVisible();
    show([turnStarted(1)]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('disables every rewind while one is pending, the fork still offered', () => {
    renderTimeline([turnStarted(1)], {
      controls: { ...NO_CONTROLS, forkFrom: vi.fn(), rewindTo: vi.fn(), rewindPending: true },
    });
    expect(screen.getByRole('button', rewindName)).toBeDisabled();
    expect(screen.getByRole('button', forkName)).toBeEnabled();
  });

  it('reads a dropped turn as history, with neither act', () => {
    renderTimeline(
      [
        turnStarted(1),
        turnStarted(2),
        sessionFrame('session.rewound', { turn: 2, files_restored: true }),
      ],
      { controls: { ...NO_CONTROLS, forkFrom: vi.fn(), rewindTo: vi.fn() } },
    );
    expect(text()).toContain('Turn 2 · dropped by the rewind to before turn 2');
    expect(screen.getAllByRole('button', forkName)).toHaveLength(1);
    expect(screen.getByRole('button', rewindName)).toHaveAccessibleDescription('Turn 1');
  });
});

describe("the agent's text", () => {
  it('grows a message and settles it, its Markdown drawn and its HTML kept as text', () => {
    const delta = sessionFrame('message.delta', { text: '**bo' }, { turn: 1 });
    const { show, container } = renderTimeline([delta]);
    expect(container.querySelector('[data-settled]')).toHaveAttribute('data-settled', 'false');
    show([
      delta,
      sessionFrame(
        'message.final',
        { text: '**bold** <img src=x>', structured: { n: 1 } },
        { turn: 1 },
      ),
    ]);
    expect(screen.getByText('Agent')).toHaveClass('tai-label');
    expect(container.querySelector('[data-settled]')).toHaveAttribute('data-settled', 'true');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(container.querySelector('img')).toBeNull();
    expect(text()).toContain('<img src=x>');
    expect(container.querySelector('pre')).toHaveTextContent('{ "n": 1 }');
  });

  it("tags a message of open work with the work's turn", () => {
    renderTimeline([
      sessionFrame('message.final', { text: 'own', structured: null }, { turn: 3 }),
      sessionFrame('message.final', { text: 'work', structured: null }, { turn: 1, work: 'w-1' }),
    ]);
    expect(screen.getAllByText(/^Work of turn/)).toHaveLength(1);
    expect(screen.getByText('Work of turn 1')).toHaveClass('tai-muted');
    expect(document.querySelector('pre')).toBeNull();
  });

  it('holds the reasoning open while it grows, closes it settled, and a press opens it', async () => {
    const first = sessionFrame('reasoning.delta', { text: 'why\n' }, { turn: 1 });
    const second = sessionFrame('reasoning.delta', { text: '*so*' }, { turn: 1 });
    const after = sessionFrame('message.delta', { text: 'a' }, { turn: 1 });
    const { show, user, container } = renderTimeline([first]);
    const details = () => container.querySelector('details');
    expect(details()).toHaveAttribute('open');
    show([first, second]);
    expect(details()).toHaveAttribute('open');
    expect(details()).toHaveAttribute('data-settled', 'false');
    expect(screen.getByText(/why\s+\*so\*/)).toHaveStyle({ whiteSpace: 'pre-wrap' });
    show([first, second, after]);
    expect(details()).not.toHaveAttribute('open');
    expect(details()).toHaveAttribute('data-settled', 'true');
    await user.click(screen.getByText('Reasoning'));
    show([first, second, after, after]);
    expect(details()).toHaveAttribute('open');
  });
});

describe('a call', () => {
  const call = sessionFrame(
    'tool.call',
    { call_id: 'c-1', name: 'search', arguments: { q: 'x' } },
    { turn: 1 },
  );
  const blocks = () => [...document.querySelectorAll('pre')].map((pre) => pre.textContent);

  it('runs, then shows its result', () => {
    const { show } = renderTimeline([call]);
    expect(badge('Tool')).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByText('search')).toHaveClass('tai-mono');
    expect(screen.getByText('Running…')).toHaveClass('tai-muted');
    expect(blocks()).toEqual(['{\n  "q": "x"\n}']);
    show([
      call,
      sessionFrame(
        'tool.result',
        { call_id: 'c-1', name: 'search', ok: true, result: 'one\ntwo' },
        { turn: 1 },
      ),
    ]);
    expect(screen.queryByText('Running…')).not.toBeInTheDocument();
    expect(blocks()).toEqual(['{\n  "q": "x"\n}', 'one\ntwo']);
  });

  it('wears the danger badge on an error', () => {
    renderTimeline([
      call,
      sessionFrame(
        'tool.result',
        { call_id: 'c-1', name: 'search', ok: false, error: 'no such tool' },
        { turn: 1 },
      ),
    ]);
    expect(badge('Tool')).toHaveAttribute('data-variant', 'danger');
    expect(blocks()[1]).toBe('no such tool');
  });

  it("says what ended before its result: the turn, or the turn and the call's work", () => {
    const work = { turn: 1, work: 'w-1' };
    renderTimeline([
      call,
      sessionFrame('tool.call', { call_id: 'c-2', name: 'fetch', arguments: {} }, work),
      sessionFrame('turn.ended', { stopped: false, duration_ms: 1 }, { turn: 1 }),
      sessionFrame('background.lost', { work_id: 'w-1', cause: 'failed' }, { turn: 1 }),
    ]);
    expect(screen.getByText('No result: the turn ended')).toHaveClass('tai-muted');
    expect(screen.getByText('No result: the turn and its work ended')).toHaveClass('tai-muted');
  });

  it('is a platform tool through the bridge, with its cost where it has one', () => {
    const bridged = (id: string) =>
      sessionFrame('bridge.call', { call_id: id, name: 'notify', arguments: {} }, { turn: 1 });
    const result = (id: string, cost: { cost_usd?: number }) =>
      sessionFrame(
        'bridge.result',
        { call_id: id, name: 'notify', ok: true, result: { sent: true }, ...cost },
        { turn: 1 },
      );
    renderTimeline([
      bridged('b-1'),
      result('b-1', { cost_usd: 0.5 }),
      bridged('b-2'),
      result('b-2', {}),
    ]);
    expect(screen.getAllByText('Platform tool')).toHaveLength(2);
    expect(screen.getAllByText(/^\$/)).toHaveLength(1);
    expect(badge('$0.500')).toHaveAttribute('data-variant', 'neutral');
  });

  it('says which of its arguments and result were not stored, and stays a success', () => {
    const named = { call_id: 'b-1', name: 'notify' };
    const answered = { ...named, ok: true as const, cost_usd: 0.5 };
    const { show } = renderTimeline([
      sessionFrame('bridge.call', named, { turn: 1 }),
      sessionFrame('bridge.result', { ...answered, result: 'sent' }, { turn: 1 }),
    ]);
    expect(screen.getByText('Arguments not stored')).toHaveClass('tai-muted');
    expect(blocks()).toEqual(['sent']);

    show([
      sessionFrame('bridge.call', { ...named, arguments: { q: 'x' } }, { turn: 1 }),
      sessionFrame('bridge.result', answered, { turn: 1 }),
    ]);
    expect(screen.getByText('Result not stored')).toHaveClass('tai-muted');
    expect(screen.queryByText('Arguments not stored')).not.toBeInTheDocument();
    expect(blocks()).toEqual(['{\n  "q": "x"\n}']);
    expect(badge('Platform tool')).toHaveAttribute('data-variant', 'primary');
    expect(badge('$0.500')).toBeInTheDocument();
  });

  it('shows the null result of a tool that returned nothing', () => {
    const answer = { call_id: 'c-1', name: 'search', ok: true as const, result: null };
    renderTimeline([call, sessionFrame('tool.result', answer, { turn: 1 })]);
    expect(blocks()[1]).toBe('null');
    expect(screen.queryByText('Result not stored')).not.toBeInTheDocument();
  });
});

describe('a question', () => {
  const ask = (overrides: Record<string, unknown> = {}) =>
    sessionFrame(
      'ask',
      {
        ask_id: 'a-1',
        question: 'Which one?',
        answer_format: 'text',
        expiry_at: '2026-12-02T09:00:00Z',
        ...overrides,
      },
      { turn: 1 },
    );

  it('waits for its card, then points at it', () => {
    const { show } = renderTimeline([ask()]);
    expect(badge('Question')).toHaveAttribute('data-variant', 'warning');
    expect(screen.getByText('Which one?')).toBeVisible();
    expect(screen.queryByText('Structured')).not.toBeInTheDocument();
    expect(screen.getByText('Pending — loading its card…')).toBeVisible();
    show([ask()], { shownCards: new Set(['a-1']) });
    expect(screen.getByText('Pending — answer it on the card below')).toBeVisible();
  });

  it('says a structured question, its words absent where it has none', () => {
    renderTimeline([ask({ question: '', payload: { k: 1 } })]);
    expect(badge('Structured')).toHaveAttribute('data-variant', 'neutral');
    expect(document.querySelectorAll('.tai-card p')).toHaveLength(0);
  });

  it.each([
    [ask(), sessionFrame('ask.answered', { ask_id: 'a-1', by: 'alice' }), 'Answered by alice'],
    [ask(), sessionFrame('ask.expired', { ask_id: 'a-1' }), 'Expired'],
    [
      ask({ on_expiry: 'resume' }),
      sessionFrame('ask.expired', { ask_id: 'a-1', on_expiry: 'resume' }),
      'Expired',
    ],
    [
      ask({ on_expiry: 'kill' }),
      sessionFrame('ask.expired', { ask_id: 'a-1', on_expiry: 'kill' }),
      'Expired — the turn ended',
    ],
    [
      ask(),
      sessionFrame('ask.withdrawn', { ask_id: 'a-1', cause: 'worker lost' }),
      'Withdrawn: worker lost',
    ],
  ])('%# ends in the words of its ending', (opening, ending, words) => {
    renderTimeline([opening, ending], { shownCards: new Set(['a-1']) });
    expect(screen.getByText(words)).toBeVisible();
    expect(screen.queryByText(/^Pending/)).not.toBeInTheDocument();
  });
});

describe('background work', () => {
  const started = sessionFrame(
    'background.started',
    { work_id: 'w-1', label: 'Build the index' },
    { turn: 1 },
  );
  const finished = (data: { ok?: boolean; result_path?: string | null } = {}) =>
    sessionFrame(
      'background.finished',
      { work_id: 'w-1', ok: true, result: 'all done', ...data },
      { turn: 1 },
    );
  const withPath = [started, finished({ result_path: '.results/w-1.txt' })];
  const link = () => screen.getByRole('button', { name: '.results/w-1.txt' });

  it('runs under its label, then shows its result', () => {
    const { show } = renderTimeline([started]);
    expect(badge('Background work')).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByText('Build the index')).toBeVisible();
    expect(screen.getByText('Running…')).toBeVisible();
    show([started, finished({ result_path: null })]);
    expect(badge('Done')).toHaveAttribute('data-variant', 'success');
    expect(document.querySelector('pre')).toHaveTextContent('all done');
    expect(screen.queryByText('Running…')).not.toBeInTheDocument();
    expect(text()).not.toContain('Full result');
    show([started, finished({ ok: false })]);
    expect(badge('Failed')).toHaveAttribute('data-variant', 'danger');
  });

  it('says why it was lost', () => {
    renderTimeline([started, sessionFrame('background.lost', { work_id: 'w-1', cause: 'closed' })]);
    expect(badge('Lost: closed')).toHaveAttribute('data-variant', 'warning');
    expect(screen.queryByText('Running…')).not.toBeInTheDocument();
  });

  it('downloads the full result, and reads its path alone once the state serves none', async () => {
    const download = vi.fn();
    const { user, show } = renderTimeline(withPath, { controls: { ...NO_CONTROLS, download } });
    expect(text()).toContain('Full result in the workspace: .results/w-1.txt');
    await user.click(link());
    expect(download.mock.calls).toEqual([[0, '.results/w-1.txt']]);
    show(withPath);
    expect(screen.getByText('.results/w-1.txt').tagName).toBe('SPAN');
  });

  it('says "Downloading…" on the link in flight, and a refusal under the row', async () => {
    const download = vi.fn();
    const controls = { ...NO_CONTROLS, download };
    const { user, show } = renderTimeline(withPath, {
      controls,
      acts: new Map([[0, { state: 'pending' }]]),
    });
    await user.click(screen.getByRole('button', { name: 'Downloading…' }));
    expect(download).not.toHaveBeenCalled();
    show(withPath, {
      controls,
      acts: new Map([[0, { state: 'refused', error: new Error('404 no such file') }]]),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('404 no such file');
    expect(link()).not.toHaveAttribute('aria-disabled');
  });
});

describe('the usage', () => {
  it('reads each figure, and "—" for one the engine gave none of', () => {
    renderTimeline([
      sessionFrame('usage', { input_tokens: 12, output_tokens: 3, cost_usd: 0.5 }, { turn: 1 }),
      sessionFrame(
        'usage',
        { input_tokens: null, output_tokens: null, cost_usd: null },
        { turn: 2 },
      ),
    ]);
    const badges = [...document.querySelectorAll('.tai-badge')].map((node) => node.textContent);
    expect(badges).toEqual(['in 12', 'out 3', '$0.500', 'in —', 'out —', '—']);
  });
});

describe('an event with no row of its own', () => {
  it('shows a frame outside the vocabulary whole', () => {
    const raw: SseFrame = { id: '7', event: 'session.renamed', data: '{"seq":7}' };
    renderTimeline([{ known: false, id: '7', raw }]);
    expect(badge('Unknown event')).toHaveAttribute('data-variant', 'warning');
    expect(JSON.parse(document.querySelector('pre')?.textContent ?? '')).toEqual(raw);
  });

  it('shows an ending whose opening the log does not hold under its own name', () => {
    renderTimeline([
      sessionFrame('ask.answered', { ask_id: 'a-9', by: 'alice' }, { turn: 2, work: 'w-1' }),
    ]);
    expect(badge('ask.answered')).toHaveAttribute('data-variant', 'warning');
    expect(screen.getByText('Work of turn 2')).toBeVisible();
    expect(screen.queryByText('Unknown event')).not.toBeInTheDocument();
    expect(JSON.parse(document.querySelector('pre')?.textContent ?? '')).toMatchObject({
      event: 'ask.answered',
      data: { ask_id: 'a-9', by: 'alice' },
    });
  });
});

describe('before the first row', () => {
  const skeletons = () => document.querySelectorAll('.tai-skeleton');

  it('holds three loading rows until the first frame', () => {
    const { show } = renderTimeline([], { connection: { state: 'opening' } });
    expect(skeletons()).toHaveLength(3);
    show([]);
    expect(skeletons()).toHaveLength(3);
    show([sessionFrame('session.asleep', {})]);
    expect(skeletons()).toHaveLength(0);
  });

  it('is empty over "Live" while the session is being opened', () => {
    renderTimeline([], { opening: true });
    expect(skeletons()).toHaveLength(0);
    expect(text()).toBe('Live');
  });
});

describe('the foot', () => {
  it.each([
    [{ state: 'opening' }, ''],
    [{ state: 'live' }, 'Live'],
    [{ state: 'reconnecting', error: null }, 'Reconnecting…'],
    [{ state: 'reconnecting', error: new Error('network down') }, 'Reconnecting… network down'],
    [{ state: 'ended' }, 'Ended: the session is closed.'],
    [{ state: 'refused', error: new Error('no such session') }, ''],
  ] as const)('%# says how the stream stands', (connection, words) => {
    renderTimeline([sessionFrame('session.asleep', {})], { connection });
    expect(text()).toBe(`Sandbox asleep${words}`);
  });
});

/** The region with a layout of its own: 100 px of it shown, 400 px the rows' until they grow. */
function laidOut(container: HTMLElement) {
  const region = container.querySelector<HTMLElement>('.tai-scroll-region');
  if (region === null) throw new Error('no region');
  const extent = { height: 400 };
  Object.defineProperty(region, 'scrollHeight', { get: () => extent.height });
  Object.defineProperty(region, 'clientHeight', { get: () => 100 });
  return {
    region,
    grow: (height: number) => {
      extent.height = height;
    },
    scrollTo: (top: number) => {
      region.scrollTop = top;
      fireEvent.scroll(region);
    },
  };
}

describe('the tail', () => {
  const log = [sessionFrame('session.asleep', {}), sessionFrame('session.woke', {})];
  const jump = { name: 'Jump to latest' };

  it('is pulled into view by new rows, until the reader scrolls up', () => {
    const { container, show } = renderTimeline(log);
    const { region, grow, scrollTo } = laidOut(container);
    show([...log, ...log]);
    expect(region.scrollTop).toBe(400);
    expect(screen.queryByRole('button', jump)).not.toBeInTheDocument();

    scrollTo(100);
    grow(500);
    show([...log, ...log, ...log]);
    expect(region.scrollTop).toBe(100);
    expect(screen.getByRole('button', jump)).toBeVisible();
  });

  it('counts a scroll near the bottom edge as at the tail', () => {
    const { container } = renderTimeline(log);
    const { scrollTo } = laidOut(container);
    scrollTo(267);
    expect(screen.getByRole('button', jump)).toBeVisible();
    scrollTo(268);
    expect(screen.queryByRole('button', jump)).not.toBeInTheDocument();
  });

  it('is followed again from "Jump to latest", the focus on the region', async () => {
    const { container, show, user } = renderTimeline(log);
    const { region, grow, scrollTo } = laidOut(container);
    scrollTo(0);
    await waitFor(() => {
      expect(region).toHaveAttribute('tabindex', '0');
    });
    expect(region).toHaveAccessibleName('Session timeline');
    await user.click(screen.getByRole('button', jump));
    expect(region.scrollTop).toBe(400);
    expect(region).toHaveFocus();
    expect(screen.queryByRole('button', jump)).not.toBeInTheDocument();
    grow(600);
    show([...log, ...log]);
    expect(region.scrollTop).toBe(600);
  });

  it('stays in view when the region is resized, and is left alone once the reader left it', () => {
    const { container } = renderTimeline(log);
    const { region, grow, scrollTo } = laidOut(container);
    const resize = () => {
      act(() => {
        flushResizeObserversFor(region);
      });
    };
    grow(450);
    resize();
    expect(region.scrollTop).toBe(450);
    scrollTo(50);
    resize();
    expect(region.scrollTop).toBe(50);
  });

  it('is followed again where a resize leaves the reader at it, with no scroll', () => {
    const { container, show } = renderTimeline(log);
    const { region, grow, scrollTo } = laidOut(container);
    scrollTo(0);
    grow(90);
    act(() => {
      flushResizeObserversFor(present(region.lastElementChild));
    });
    expect(screen.queryByRole('button', jump)).not.toBeInTheDocument();
    grow(500);
    show([...log, ...log]);
    expect(region.scrollTop).toBe(500);
  });

  it('stays in view when the rows above it take their height', () => {
    const { container } = renderTimeline(log);
    const { region, grow } = laidOut(container);
    grow(700);
    act(() => {
      flushResizeObserversFor(present(region.lastElementChild));
    });
    expect(region.scrollTop).toBe(700);
  });

  it("keeps a refusal drawn under the tail's row in view", () => {
    const refused = [sessionFrame('error', { code: 'close_refused', message: 'busy' })];
    const { rows } = propsOver(refused);
    const { container, show } = renderTimeline(refused, { rows });
    const { region, grow } = laidOut(container);
    grow(420);
    show(refused, { rows, acts: new Map([[0, { state: 'refused', error: new Error('409') }]]) });
    expect(region.scrollTop).toBe(420);
  });

  it('puts "Jump to latest" between the region and the controls of its rows', async () => {
    const { container, user } = renderTimeline([turnStarted(1)], {
      controls: { ...NO_CONTROLS, forkFrom: vi.fn() },
    });
    const { region, scrollTo } = laidOut(container);
    scrollTo(0);
    await waitFor(() => {
      expect(region).toHaveAttribute('tabindex', '0');
    });
    await user.tab();
    expect(region).toHaveFocus();
    await user.tab();
    expect(within(region).getByRole('button', jump)).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Fork from here' })).toHaveFocus();
  });

  it('keeps the focus in the region when "Jump to latest" leaves as the reader reaches the tail', async () => {
    const { container } = renderTimeline(log);
    const { region, scrollTo } = laidOut(container);
    scrollTo(0);
    screen.getByRole('button', jump).focus();
    scrollTo(300);
    expect(screen.queryByRole('button', jump)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(region).toHaveFocus();
    });
  });
});

const turns = (count: number) =>
  foldSessionEvents(
    EMPTY_TIMELINE,
    Array.from({ length: count }, (_, at) => turnStarted(at + 1)),
  ).rows;

describe("the reader's line", () => {
  const REGION_TOP = 50;
  const UNDRAWN_GROUP = 4000;
  const ROW = 90;
  const GROUP = 50 * ROW;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * A log of 320 turns, its last two groups drawn and the five before them not, where a drawn row
   * is as tall as the test says and every element stands where those heights put it.
   */
  function readLog() {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
    const { container } = renderTimeline([], { rows: turns(320) });
    const { region, grow, scrollTo } = laidOut(container);
    const rows = present(region.lastElementChild);
    const tall = new Map<Element, number>();
    const heightOf = (element: Element): number => {
      if (element.parentElement !== rows) return tall.get(element) ?? ROW;
      if (element.childElementCount === 0) return UNDRAWN_GROUP;
      return heightOfAll([...element.children]);
    };
    const heightOfAll = (elements: readonly Element[]): number =>
      elements.reduce((sum, element) => sum + heightOf(element), 0);
    const topOf = (element: Element): number => {
      if (element === region) return REGION_TOP;
      if (element === rows) return REGION_TOP - region.scrollTop;
      const parent = present(element.parentElement);
      const siblings = [...parent.children];
      return topOf(parent) + heightOfAll(siblings.slice(0, siblings.indexOf(element)));
    };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const height = this === region ? 100 : heightOf(this);
      return new DOMRect(0, topOf(this), 0, height);
    });
    const layOut = () => {
      grow(heightOfAll([...rows.children]));
      act(() => {
        flushResizeObserversFor(rows);
      });
    };
    layOut();
    const drawOneMore = () => {
      act(() => {
        frames.shift()?.(0);
      });
    };
    const rowOf = (turn: number): Element => {
      const name = screen.getByText(`Turn ${String(turn)}`);
      const row = [...rows.children]
        .flatMap((group) => [...group.children])
        .find((each) => each.contains(name));
      return present(row ?? null);
    };
    return {
      region,
      groups: () => [...rows.children],
      scrollTo,
      topOf: (turn: number) => topOf(rowOf(turn)),
      drawOneMore,
      /** The next frame, which draws one more group, and the layout after it. */
      draw: () => {
        drawOneMore();
        layOut();
      },
      growRow: (turn: number, height: number) => {
        tall.set(rowOf(turn), height);
        layOut();
      },
    };
  }

  it('marks a group not drawn yet as loading, as tall as it is taken to be', () => {
    const { groups, draw } = readLog();
    const loading = () => groups().map((group) => group.classList.contains('tai-skeleton'));
    expect(loading()).toEqual([true, true, true, true, true, false, false]);
    expect(groups()[0]).toHaveStyle({ height: `${String(UNDRAWN_GROUP)}px` });
    draw();
    expect(loading()).toEqual([true, true, true, true, false, false, false]);
  });

  it('keeps the line the reader reads where it is while a group above it is drawn', () => {
    const { region, scrollTo, topOf, draw } = readLog();
    scrollTo(5 * UNDRAWN_GROUP);
    expect(topOf(251)).toBe(REGION_TOP);
    draw();
    expect(screen.getByText('Turn 201')).toBeInTheDocument();
    expect(region.scrollTop).toBe(4 * UNDRAWN_GROUP + GROUP);
    expect(topOf(251)).toBe(REGION_TOP);
    draw();
    expect(screen.getByText('Turn 151')).toBeInTheDocument();
    expect(topOf(251)).toBe(REGION_TOP);
  });

  it('keeps it where a scroll is told between a group drawn and its resize', () => {
    const { region, scrollTo, topOf, drawOneMore } = readLog();
    scrollTo(5 * UNDRAWN_GROUP);
    drawOneMore();
    scrollTo(region.scrollTop - 40);
    expect(topOf(251)).toBe(REGION_TOP + 40);
  });

  it('keeps it while a row above it in its own group grows', () => {
    const { scrollTo, topOf, growRow } = readLog();
    scrollTo(5 * UNDRAWN_GROUP + 10 * ROW + 30);
    expect(topOf(261)).toBe(REGION_TOP - 30);
    growRow(255, 400);
    expect(topOf(261)).toBe(REGION_TOP - 30);
  });

  it("leaves the reader's place alone while the rows below it grow", () => {
    const { region, scrollTo, growRow } = readLog();
    scrollTo(5 * UNDRAWN_GROUP);
    growRow(320, 900);
    expect(region.scrollTop).toBe(5 * UNDRAWN_GROUP);
  });

  it('takes the line drawn where the reader looked at a group not drawn yet', () => {
    const { region, scrollTo, topOf, draw } = readLog();
    scrollTo(4 * UNDRAWN_GROUP + 10 * ROW);
    draw();
    expect(region.scrollTop).toBe(4 * UNDRAWN_GROUP + 10 * ROW);
    expect(topOf(211)).toBe(REGION_TOP);
    draw();
    expect(topOf(211)).toBe(REGION_TOP);
  });

  it("switches the region's own anchoring off", () => {
    const { region } = readLog();
    expect(region.style.getPropertyValue('overflow-anchor')).toBe('none');
  });
});

describe('a long log', () => {
  const shown = () => screen.queryAllByText(/^Turn \d+$/).map((label) => label.textContent);
  const named = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, at) => `Turn ${String(from + at)}`);

  it('shows its tail at once, and then every row before it, in log order', async () => {
    renderTimeline([], { rows: turns(320) });
    expect(shown()).toEqual(named(251, 320));
    await waitFor(() => {
      expect(shown()).toEqual(named(1, 320));
    });
  });

  it('keeps the rows it shows where many more arrive at once', () => {
    const { show } = renderTimeline([], { rows: turns(60) });
    const first = screen.getByText('Turn 1');
    show([], { rows: turns(320) });
    expect(first).toBeInTheDocument();
    expect(shown()).toEqual([...named(1, 100), ...named(251, 320)]);
  });

  it('shows its tail at once again where the history is read again from its start', () => {
    const { show } = renderTimeline([], { rows: turns(100) });
    show([], { rows: turns(1) });
    show([], { rows: turns(320) });
    expect(shown()).toEqual([...named(1, 50), ...named(251, 320)]);
  });

  it('draws no row of a timeline that left', () => {
    const frame = vi.spyOn(globalThis, 'cancelAnimationFrame');
    const { unmount } = renderTimeline([], { rows: turns(320) });
    unmount();
    expect(frame).toHaveBeenCalledTimes(1);
    frame.mockRestore();
  });
});

it('draws again only the rows a new frame changed', () => {
  const words = vi.fn(() => 'the cause');
  const expired = sessionFrame('session.expired', {
    expires_at: '2026-12-02T09:00:00Z',
    cause: 'lifetime',
  });
  const first = foldSessionEvents(EMPTY_TIMELINE, [expired]);
  const second = foldSessionEvents(first, [
    sessionFrame('session.closed', { by: 'a', forced: false }),
  ]);
  const { show } = renderTimeline([], { rows: first.rows, expiryWords: words });
  const drawn = words.mock.calls.length;
  show([], { rows: second.rows, expiryWords: words });
  expect(screen.getByText('Closed by a')).toBeVisible();
  expect(words).toHaveBeenCalledTimes(drawn);
});
