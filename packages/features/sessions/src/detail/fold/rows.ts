/** The rows a session's event log folds into. */
import type { SessionEventOf, SseFrame } from '@tai42/api-client';

/**
 * Who a row's event belongs to: a turn itself, or the open work `workId` that turn started. `turn`
 * is `0` on a row of the session itself.
 */
export interface RowOwner {
  readonly turn: number;
  readonly workId?: string;
}

/** A row of one event alone. */
export interface EventRow extends RowOwner {
  readonly kind: 'event';
  readonly event: SessionEventOf<
    | 'session.opened'
    | 'session.agent_version'
    | 'session.asleep'
    | 'session.woke'
    | 'session.expired'
    | 'session.failed'
    | 'session.closed'
    | 'session.forked'
    | 'session.rewound'
    | 'kind.shutdown_failed'
    | 'tools.changed'
    | 'turn.ended'
    | 'usage'
    | 'error'
  >;
}

/** One input, by its newest echo. */
export interface InputRow extends RowOwner {
  readonly kind: 'input';
  readonly echo: SessionEventOf<'input.received' | 'input.queued' | 'input.dropped'>;
  /** Waiting for a turn to start on it. */
  readonly queued: boolean;
}

/** The divider a turn opens with. */
export interface TurnRow extends RowOwner {
  readonly kind: 'turn';
  /** Set on a turn the engine started; its `kind` is `null` while the engine has not named it. */
  readonly origin?: { readonly kind: string | null };
  /** The turn the first rewind that dropped this one went back to before. */
  readonly droppedBefore?: number;
}

export interface MessageRow extends RowOwner {
  readonly kind: 'message';
  readonly text: string;
  readonly structured?: unknown;
  /** False while the message still grows. */
  readonly settled: boolean;
}

export interface ReasoningRow extends RowOwner {
  readonly kind: 'reasoning';
  readonly text: string;
  /** False while the reasoning still grows. */
  readonly settled: boolean;
}

/** How a call stands; `unanswered` names what ended before it had a result. */
export type CallOutcome =
  | { readonly state: 'running' }
  | { readonly state: 'unanswered'; readonly ended: 'turn' | 'work' }
  | {
      readonly state: 'answered';
      readonly result: SessionEventOf<'tool.result' | 'bridge.result'>;
    };

/** One call: the engine's own tool, or a platform tool through the bridge. */
export interface CallRow extends RowOwner {
  readonly kind: 'call';
  readonly call: SessionEventOf<'tool.call' | 'bridge.call'>;
  readonly outcome: CallOutcome;
}

export interface QuestionRow extends RowOwner {
  readonly kind: 'question';
  readonly ask: SessionEventOf<'ask'>['data'];
  /** Absent while the question is pending. */
  readonly ending?: SessionEventOf<'ask.answered' | 'ask.expired' | 'ask.withdrawn'>;
}

/** One background work. Its `workId` is the work that started it, never its own id. */
export interface BackgroundRow extends RowOwner {
  readonly kind: 'background';
  readonly work: SessionEventOf<'background.started'>['data'];
  /** Absent while the work runs. */
  readonly ending?: SessionEventOf<'background.finished' | 'background.lost'>;
}

/** An ending event whose opening event the log does not hold. */
export interface UnpairedRow extends RowOwner {
  readonly kind: 'unpaired';
  readonly event: SessionEventOf<
    | 'tool.result'
    | 'bridge.result'
    | 'ask.answered'
    | 'ask.expired'
    | 'ask.withdrawn'
    | 'background.finished'
    | 'background.lost'
  >;
}

/** A frame the vocabulary does not take. */
export interface UnknownRow {
  readonly kind: 'unknown';
  readonly raw: SseFrame;
}

/** The first row of a history read again from its start. */
export interface ReplayedRow {
  readonly kind: 'replayed';
}

export type TimelineRow =
  | EventRow
  | InputRow
  | TurnRow
  | MessageRow
  | ReasoningRow
  | CallRow
  | QuestionRow
  | BackgroundRow
  | UnpairedRow
  | UnknownRow
  | ReplayedRow;
