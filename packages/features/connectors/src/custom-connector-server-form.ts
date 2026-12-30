/**
 * What the server step holds between its presses, for a new connector and for one under edit: the
 * draft with what stands where nothing was typed, the look-ups, and the text under each control —
 * what is missing once it was pressed, else the server's refusal.
 */
import type { ConnectorTypeView } from '@tai42/api-client';
import { useState } from 'react';

import { missingOf, type ServerControl, type ServerTexts } from './custom-connector-body';
import {
  filled,
  type FilledDraft,
  type Found,
  type ServerDraft,
  signInUrl,
} from './custom-connector-draft';
import { drawsControl, placedRefusal, type Refusal } from './custom-connector-refusal';

export interface Presses {
  /** The server step was pressed as it stands. */
  readonly submitted: boolean;
  /** How many presses found something wrong. */
  readonly faults: number;
  readonly refusal: Refusal | null;
}

const NONE: Presses = { submitted: false, faults: 0, refusal: null };

/** The texts under the server step's controls, and the refusal that has none there. */
export interface ServerSays {
  readonly texts: ServerTexts;
  readonly unplaced: Refusal | null;
}

export function serverSays(
  type: ConnectorTypeView,
  draft: FilledDraft,
  { submitted, refusal }: Presses,
): ServerSays {
  const texts = new Map<ServerControl, string>();
  let unplaced = refusal;
  if (refusal?.at === 'control' && drawsControl(refusal.control, type, draft)) {
    texts.set(refusal.control, refusal.text);
    unplaced = null;
  }
  if (submitted) {
    for (const [control, text] of missingOf(type, draft)) texts.set(control, text);
  }
  return { texts, unplaced };
}

export interface ServerPresses {
  readonly presses: Presses;
  /** Whether the step is whole; one that is not says what is missing. */
  readonly passes: (type: ConnectorTypeView, draft: FilledDraft) => boolean;
  /** The server refused the save; answers where that shows. */
  readonly refuse: (error: unknown, type: ConnectorTypeView, draft: FilledDraft) => Refusal;
}

export function useServerPresses(): ServerPresses {
  const [presses, setPresses] = useState(NONE);
  return {
    presses,
    passes: (type, draft) => {
      const whole = missingOf(type, draft).size === 0;
      setPresses(({ faults }) => ({
        submitted: !whole,
        faults: whole ? faults : faults + 1,
        refusal: null,
      }));
      return whole;
    },
    refuse: (error, type, draft) => {
      const refusal = placedRefusal(error, type, draft);
      setPresses(({ faults }) => ({ submitted: false, faults: faults + 1, refusal }));
      return refusal;
    },
  };
}

/** `draft` filled with what the look-up of its address found, for a new connector. */
export function filledFrom(
  type: ConnectorTypeView,
  draft: ServerDraft,
  foundAt: (url: string) => Found | null,
): FilledDraft {
  return filled(type, draft, foundAt(signInUrl(type, draft)));
}
