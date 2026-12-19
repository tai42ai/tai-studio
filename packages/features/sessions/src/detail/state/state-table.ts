/**
 * What the detail offers and says in each state of its session: the one table its composer, state
 * line, acts and files panel read.
 */
import type { schemas } from '@tai42/api-client';

import type { Timeline } from '../fold';
import { closedText, CLOSING_TEXT, expiredLine, failedText, idleText } from './state-text';

type Session = schemas.Session;

/** `fork` and `rewind` are also a turn's own, where the turn is in the conversation. */
export type SessionAct = 'stop' | 'fork' | 'move' | 'close' | 'rewind';

export interface ComposerMode {
  readonly placeholder: string;
  readonly disabled: boolean;
}

/** What the files panel shows. */
export type FilesBody = 'listing' | 'starting' | 'asleep' | 'off' | 'opening' | 'removed';

export interface FilesMode {
  readonly body: FilesBody;
  readonly uploads: boolean;
  /** Whether the workspace still serves a file's bytes. */
  readonly downloads: boolean;
}

interface StateRow {
  /** `null` where the session takes no more messages. */
  readonly composer: ComposerMode | null;
  readonly acts: readonly SessionAct[];
  /** The state's own line, `null` where it has nothing to say. */
  readonly text: (session: Session, timeline: Timeline) => string | null;
  readonly files: (compute: schemas.SessionCompute) => FilesMode;
}

const SENDS: ComposerMode = { placeholder: 'Message the agent', disabled: false };

const BODY_OF_COMPUTE: Readonly<Record<schemas.SessionCompute, FilesBody>> = {
  running: 'listing',
  creating: 'starting',
  asleep: 'asleep',
  none: 'off',
};

const takesFiles = (compute: schemas.SessionCompute): FilesMode => ({
  body: BODY_OF_COMPUTE[compute],
  uploads: true,
  downloads: true,
});

const removed = (): FilesMode => ({ body: 'removed', uploads: false, downloads: false });

const STATE_TABLE: Readonly<Record<schemas.SessionState, StateRow>> = {
  opening: {
    composer: { ...SENDS, disabled: true },
    acts: ['fork', 'close', 'rewind'],
    text: () => 'The session is being prepared.',
    files: () => ({ body: 'opening', uploads: true, downloads: true }),
  },
  idle: {
    composer: SENDS,
    acts: ['fork', 'move', 'close', 'rewind'],
    text: idleText,
    files: takesFiles,
  },
  running: {
    composer: SENDS,
    acts: ['stop', 'fork', 'move', 'close', 'rewind'],
    text: () => 'The agent is working. A message you send now runs as the next turn.',
    files: takesFiles,
  },
  waiting: {
    composer: SENDS,
    acts: ['stop', 'fork', 'move', 'close', 'rewind'],
    text: () =>
      'The agent asked a question. Answer it on its card; a message you send now runs as the next turn.',
    files: takesFiles,
  },
  failed: {
    composer: { ...SENDS, placeholder: 'Send a message to retry' },
    acts: ['fork', 'move', 'close', 'rewind'],
    text: (_session, timeline) => failedText(timeline),
    files: takesFiles,
  },
  expired: {
    composer: null,
    acts: ['fork', 'close'],
    text: expiredLine,
    files: (compute) => ({ ...takesFiles(compute), uploads: false }),
  },
  closing: {
    composer: null,
    acts: [],
    text: () => CLOSING_TEXT,
    files: removed,
  },
  closed: {
    composer: null,
    acts: [],
    text: closedText,
    files: removed,
  },
};

export const stateRow = (state: schemas.SessionState): StateRow => STATE_TABLE[state];
