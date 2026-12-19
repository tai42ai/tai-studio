/** The fold of a session's event log into the timeline's rows. */
import type { ParsedSessionEvent, SessionEvent, SessionEventOf } from '@tai42/api-client';

import type {
  CallRow,
  EventRow,
  InputRow,
  MessageRow,
  ReasoningRow,
  RowOwner,
  TimelineRow,
  UnpairedRow,
} from './rows';

/** An act whose outcome travels on the stream. */
export type StreamedAct = 'close' | 'move' | 'rewind';

/** A row that ends where what can still add to it ends. */
type OpenRow = MessageRow | ReasoningRow | CallRow;

export interface Timeline {
  /**
   * In log order. Rows are only appended or changed in place, so a row's position identifies it
   * until the history is replayed; a row no event changed is the same object.
   */
  readonly rows: readonly TimelineRow[];
  /** The positions of the growing messages and reasonings and of the running calls. */
  readonly open: readonly number[];
  /**
   * How many events that end each act have arrived, in any reading of the log: an act sent at one
   * count has its outcome once the count is another.
   */
  readonly outcomes: Readonly<Record<StreamedAct, number>>;
  /** How many times the history was read again from its start: a position holds within one. */
  readonly replays: number;
}

export const EMPTY_TIMELINE: Timeline = {
  rows: [],
  open: [],
  outcomes: { close: 0, move: 0, rewind: 0 },
  replays: 0,
};

/** The timeline a history read again from its start begins with. */
export function replayedTimeline(previous: Timeline): Timeline {
  return {
    ...EMPTY_TIMELINE,
    rows: [{ kind: 'replayed' }],
    outcomes: previous.outcomes,
    replays: previous.replays + 1,
  };
}

interface Draft {
  readonly rows: TimelineRow[];
  open: number[];
  readonly outcomes: Record<StreamedAct, number>;
}

const ownerOf = ({ turn, work_id }: SessionEvent): RowOwner =>
  work_id === undefined ? { turn } : { turn, workId: work_id };

const sameOwner = (row: RowOwner, owner: RowOwner): boolean =>
  row.turn === owner.turn && row.workId === owner.workId;

function appendOpen(draft: Draft, row: OpenRow): void {
  draft.open.push(draft.rows.length);
  draft.rows.push(row);
}

type RowOf<Kind extends TimelineRow['kind']> = Extract<TimelineRow, { kind: Kind }>;

/** Change the newest row of `kind` that `matches`; its position, or -1 where there is none. */
function patch<Kind extends TimelineRow['kind']>(
  draft: Draft,
  kind: Kind,
  matches: (row: RowOf<Kind>) => boolean,
  change: (row: RowOf<Kind>) => TimelineRow,
): number {
  const index = draft.rows.findLastIndex((row) => row.kind === kind && matches(row as RowOf<Kind>));
  if (index !== -1) draft.rows[index] = change(draft.rows[index] as RowOf<Kind>);
  return index;
}

function settled(row: OpenRow): OpenRow {
  if (row.kind !== 'call') return { ...row, settled: true };
  const ended = row.workId === undefined ? 'turn' : 'work';
  return { ...row, outcome: { state: 'unanswered', ended } };
}

/** Settle, as they stand, the open rows `ends` accepts. */
function settleOpen(draft: Draft, ends: (row: OpenRow) => boolean): void {
  draft.open = draft.open.filter((index) => {
    const row = draft.rows[index] as OpenRow;
    if (!ends(row)) return true;
    draft.rows[index] = settled(row);
    return false;
  });
}

/** The position of the owner's growing row of `kind`. */
function growing(draft: Draft, kind: 'message' | 'reasoning', owner: RowOwner): number | undefined {
  return draft.open.find((index) => {
    const row = draft.rows[index] as OpenRow;
    return row.kind === kind && sameOwner(row, owner);
  });
}

function grow(draft: Draft, event: SessionEventOf<'message.delta' | 'reasoning.delta'>): void {
  const kind = event.event === 'message.delta' ? 'message' : 'reasoning';
  const owner = ownerOf(event);
  const index = growing(draft, kind, owner);
  if (index === undefined) {
    appendOpen(draft, { ...owner, kind, text: event.data.text, settled: false });
    return;
  }
  const row = draft.rows[index] as MessageRow | ReasoningRow;
  draft.rows[index] = { ...row, text: row.text + event.data.text };
}

function finishMessage(draft: Draft, event: SessionEventOf<'message.final'>): void {
  const owner = ownerOf(event);
  const row: MessageRow = {
    ...owner,
    kind: 'message',
    text: event.data.text,
    // `null` is the wire's word for no structured value.
    ...(event.data.structured == null ? {} : { structured: event.data.structured }),
    settled: true,
  };
  const index = growing(draft, 'message', owner);
  if (index === undefined) {
    draft.rows.push(row);
    return;
  }
  draft.rows[index] = row;
  draft.open = draft.open.filter((open) => open !== index);
}

function appendEvent(draft: Draft, event: EventRow['event']): void {
  draft.rows.push({ ...ownerOf(event), kind: 'event', event });
}

function echoInput(draft: Draft, event: InputRow['echo']): void {
  const row: InputRow = {
    ...ownerOf(event),
    kind: 'input',
    echo: event,
    queued: event.event === 'input.queued',
  };
  const index = patch(
    draft,
    'input',
    (held) => held.echo.data.input_id === event.data.input_id,
    () => row,
  );
  if (index === -1) draft.rows.push(row);
}

function startTurn(draft: Draft, event: SessionEventOf<'turn.started'>): void {
  const { data } = event;
  if ('origin' in data) {
    draft.rows.push({ ...ownerOf(event), kind: 'turn', origin: { kind: data.origin.kind } });
    return;
  }
  patch(
    draft,
    'input',
    (row) => row.echo.data.input_id === data.input_id,
    (row) => ({ ...row, queued: false }),
  );
  draft.rows.push({ ...ownerOf(event), kind: 'turn' });
}

function endTurn(draft: Draft, event: SessionEventOf<'turn.ended'>): void {
  settleOpen(draft, (row) => row.workId === undefined && row.turn === event.turn);
  const { origin } = event.data;
  if (origin !== undefined) {
    patch(
      draft,
      'turn',
      (row) => row.turn === event.turn,
      (row) => ({ ...row, origin: { kind: origin.kind } }),
    );
  }
  appendEvent(draft, event);
}

/** The session's end ends every message and the turns' own calls; a work's call ends with its work. */
function endSession(
  draft: Draft,
  event: SessionEventOf<'session.failed' | 'session.closed' | 'session.expired'>,
): void {
  settleOpen(draft, (row) => row.kind !== 'call' || row.workId === undefined);
  appendEvent(draft, event);
}

function rewind(draft: Draft, event: SessionEventOf<'session.rewound'>): void {
  const before = event.data.turn;
  draft.rows.forEach((row, index) => {
    if (row.kind === 'turn' && row.turn >= before && row.droppedBefore === undefined) {
      draft.rows[index] = { ...row, droppedBefore: before };
    }
  });
  appendEvent(draft, event);
}

function appendUnpaired(draft: Draft, event: UnpairedRow['event']): void {
  draft.rows.push({ ...ownerOf(event), kind: 'unpaired', event });
}

function startCall(draft: Draft, event: CallRow['call']): void {
  appendOpen(draft, {
    ...ownerOf(event),
    kind: 'call',
    call: event,
    outcome: { state: 'running' },
  });
}

function answerCall(draft: Draft, event: SessionEventOf<'tool.result' | 'bridge.result'>): void {
  const opening = event.event === 'tool.result' ? 'tool.call' : 'bridge.call';
  const index = patch(
    draft,
    'call',
    (row) => row.call.event === opening && row.call.data.call_id === event.data.call_id,
    (row) => ({ ...row, outcome: { state: 'answered', result: event } }),
  );
  if (index === -1) appendUnpaired(draft, event);
  else draft.open = draft.open.filter((open) => open !== index);
}

function endAsk(
  draft: Draft,
  event: SessionEventOf<'ask.answered' | 'ask.expired' | 'ask.withdrawn'>,
): void {
  const index = patch(
    draft,
    'question',
    (row) => row.ask.ask_id === event.data.ask_id,
    (row) => ({ ...row, ending: event }),
  );
  if (index === -1) appendUnpaired(draft, event);
}

function endWork(
  draft: Draft,
  event: SessionEventOf<'background.finished' | 'background.lost'>,
): void {
  settleOpen(draft, (row) => row.workId === event.data.work_id);
  const index = patch(
    draft,
    'background',
    (row) => row.work.work_id === event.data.work_id,
    (row) => ({ ...row, ending: event }),
  );
  if (index === -1) appendUnpaired(draft, event);
}

type Fold<Name extends SessionEvent['event']> = (draft: Draft, event: SessionEventOf<Name>) => void;

const FOLDS: { readonly [Name in SessionEvent['event']]: Fold<Name> } = {
  'session.opened': appendEvent,
  'session.agent_version': appendEvent,
  'session.asleep': appendEvent,
  'session.woke': appendEvent,
  'session.expired': endSession,
  'session.failed': endSession,
  'session.closed': endSession,
  'session.forked': appendEvent,
  'session.rewound': rewind,
  'kind.shutdown_failed': appendEvent,
  'tools.changed': appendEvent,
  'input.received': echoInput,
  'input.queued': echoInput,
  'input.dropped': echoInput,
  'turn.started': startTurn,
  'turn.ended': endTurn,
  'message.delta': grow,
  'reasoning.delta': grow,
  'message.final': finishMessage,
  'tool.call': startCall,
  'tool.result': answerCall,
  'bridge.call': startCall,
  'bridge.result': answerCall,
  ask: (draft, event) => {
    draft.rows.push({ ...ownerOf(event), kind: 'question', ask: event.data });
  },
  'ask.answered': endAsk,
  'ask.expired': endAsk,
  'ask.withdrawn': endAsk,
  'background.started': (draft, event) => {
    draft.rows.push({ ...ownerOf(event), kind: 'background', work: event.data });
  },
  'background.finished': endWork,
  'background.lost': endWork,
  usage: appendEvent,
  error: appendEvent,
};

const REFUSED_ACT: ReadonlyMap<string, StreamedAct> = new Map([
  ['close_refused', 'close'],
  ['agent_version_refused', 'move'],
  ['rewind_refused', 'rewind'],
]);

/** The acts `event` is an outcome of: a failed session ends every act under way. */
function actsEndedBy(event: SessionEvent): readonly StreamedAct[] {
  switch (event.event) {
    case 'session.closed':
      return ['close'];
    case 'session.agent_version':
      return ['move'];
    case 'session.rewound':
      return ['rewind'];
    case 'session.failed':
      return ['close', 'move', 'rewind'];
    case 'error': {
      const act = REFUSED_ACT.get(event.data.code);
      return act === undefined ? [] : [act];
    }
    default:
      return [];
  }
}

function foldEvent(draft: Draft, event: SessionEvent): void {
  if (event.event !== 'reasoning.delta') {
    const owner = ownerOf(event);
    settleOpen(draft, (row) => row.kind === 'reasoning' && sameOwner(row, owner));
  }
  (FOLDS[event.event] as Fold<SessionEvent['event']>)(draft, event);
  for (const act of actsEndedBy(event)) draft.outcomes[act] += 1;
}

/**
 * Fold `events`, in the order they arrived, onto `timeline`. The rows are copied once a call, so
 * frames that arrive together are folded together.
 */
export function foldSessionEvents(
  timeline: Timeline,
  events: readonly ParsedSessionEvent[],
): Timeline {
  const draft: Draft = {
    rows: [...timeline.rows],
    open: [...timeline.open],
    outcomes: { ...timeline.outcomes },
  };
  for (const parsed of events) {
    if (parsed.known) foldEvent(draft, parsed.event);
    else draft.rows.push({ kind: 'unknown', raw: parsed.raw });
  }
  return { ...draft, replays: timeline.replays };
}
