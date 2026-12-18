/**
 * The words and the colour of a session's states, and the words of its compute: the one table
 * every sessions screen reads.
 */
import type { schemas } from '@tai42/api-client';

type SessionState = schemas.SessionState;
type SessionCompute = schemas.SessionCompute;

/** The `Badge` variants a state wears. */
export type SessionStateVariant = 'neutral' | 'primary' | 'warning' | 'danger';

interface StateLook {
  readonly word: string;
  readonly variant: SessionStateVariant;
}

const STATE_LOOK: Readonly<Record<SessionState, StateLook>> = {
  opening: { word: 'Opening', variant: 'neutral' },
  idle: { word: 'Idle', variant: 'neutral' },
  running: { word: 'Running', variant: 'primary' },
  waiting: { word: 'Waiting', variant: 'warning' },
  failed: { word: 'Failed', variant: 'danger' },
  expired: { word: 'Expired', variant: 'warning' },
  closing: { word: 'Closing', variant: 'neutral' },
  closed: { word: 'Closed', variant: 'neutral' },
};

const COMPUTE_WORD: Readonly<Record<SessionCompute, string>> = {
  creating: 'Starting',
  running: 'Up',
  asleep: 'Asleep',
  none: 'Off',
};

/** The eight states, in the order a choice of them lists. */
export const SESSION_STATES = Object.keys(STATE_LOOK) as readonly SessionState[];

export const sessionStateWord = (state: SessionState): string => STATE_LOOK[state].word;

export const sessionStateVariant = (state: SessionState): SessionStateVariant =>
  STATE_LOOK[state].variant;

export const sessionComputeWord = (compute: SessionCompute): string => COMPUTE_WORD[compute];
