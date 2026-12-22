/**
 * The line the last finished act left on the page's view, and the notice of a failed sign-in
 * that returned to the page, which outlives that line: a connect page of the sign-in's
 * connector carries it to its dialog, and shows it itself where no other line stands.
 */
import { useLandedOn } from '@tai42/studio-sdk';
import { useCallback, useState } from 'react';

import type { ActLine } from './act-line';
import type { OAuthNotice } from './oauth';

interface ReturnedFailure {
  readonly connector: string;
  readonly notice: OAuthNotice;
}

export function usePageLine(
  detailId: string | null,
  pageConnector: string | null,
): {
  /** The line that stands on the view. */
  readonly on: ActLine | null;
  readonly land: (line: ActLine | null) => void;
  readonly landOn: (at: string | null, line: ActLine) => void;
  /** The person ends the line that stands. */
  readonly dismiss: () => void;
  /** The notice the connect page's dialog is to open with. */
  readonly carried: OAuthNotice | null;
  /** The connect page's dialog opened with `carried`. */
  readonly takeCarried: () => void;
  /** A sign-in to `connector` returned here and failed; `null` where nothing names one. */
  readonly landReturned: (connector: string | null, notice: OAuthNotice) => void;
  /** A connection to `connectorId` is made: its failed sign-in has nothing left to say. */
  readonly dropReturned: (connectorId: string | null) => void;
} {
  const { on: landed, land, landOn } = useLandedOn<string | null, ActLine>(detailId);
  const [returned, setReturned] = useState<ReturnedFailure | null>(null);
  const carried =
    returned !== null && returned.connector === pageConnector ? returned.notice : null;
  const on: ActLine | null =
    landed ?? (carried === null ? null : { kind: 'not-connected', notice: carried });
  const saysReturned = on?.kind === 'not-connected' && on.notice === returned?.notice;

  const landReturned = useCallback(
    (connector: string | null, notice: OAuthNotice): void => {
      land({ kind: 'not-connected', notice });
      setReturned(connector === null ? null : { connector, notice });
    },
    [land],
  );
  const dropReturned = useCallback((connectorId: string | null): void => {
    setReturned((now) => (now?.connector === connectorId ? null : now));
  }, []);
  return {
    on,
    land,
    landOn,
    dismiss: () => {
      land(null);
      if (saysReturned) setReturned(null);
    },
    carried,
    takeCarried: () => {
      if (saysReturned) land(null);
      setReturned(null);
    },
    landReturned,
    dropReturned,
  };
}
