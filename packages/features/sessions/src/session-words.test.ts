/** The words and colours of every session state and compute, and the states' order. */
import { schemas } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  SESSION_STATES,
  sessionComputeWord,
  sessionStateVariant,
  sessionStateWord,
} from './session-words';

describe('the session states', () => {
  it('reads each state by its word and its colour, in the order a choice lists them', () => {
    expect(
      SESSION_STATES.map((state) => [state, sessionStateWord(state), sessionStateVariant(state)]),
    ).toEqual([
      ['opening', 'Opening', 'neutral'],
      ['idle', 'Idle', 'neutral'],
      ['running', 'Running', 'primary'],
      ['waiting', 'Waiting', 'warning'],
      ['failed', 'Failed', 'danger'],
      ['expired', 'Expired', 'warning'],
      ['closing', 'Closing', 'neutral'],
      ['closed', 'Closed', 'neutral'],
    ]);
  });

  it('holds every state the server sends', () => {
    expect([...SESSION_STATES].sort()).toEqual([...schemas.sessionState.options].sort());
  });
});

describe('the compute words', () => {
  it('reads every compute the server sends by its word', () => {
    expect(
      Object.fromEntries(
        schemas.sessionCompute.options.map((compute) => [compute, sessionComputeWord(compute)]),
      ),
    ).toEqual({ creating: 'Starting', running: 'Up', asleep: 'Asleep', none: 'Off' });
  });
});
