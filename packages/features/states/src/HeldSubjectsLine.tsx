/**
 * The line above a Records table when some of the state's subjects are held by a pending save
 * that has not applied — a failed save, or one waiting for its turn's reply outcome (or held
 * behind such a save) past the deadline: their rows show the last applied data. "Pending saves"
 * scrolls to the card that retries a failed save and discards either kind. Nothing renders when
 * no subject is held.
 */
import type { HeldPendingSave } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { subjectIdentity } from './keys';
import { PENDING_SAVES_CARD_ID } from './PendingSavesCard';

export function HeldSubjectsLine({
  held = [],
}: {
  readonly held?: readonly HeldPendingSave[] | undefined;
}): ReactNode {
  const subjects = new Set(
    held.flatMap((save) => save.subjects.map((subject) => subjectIdentity(subject))),
  );
  if (subjects.size === 0) return null;
  return (
    <p style={{ margin: 0, color: 'var(--tai-color-warn-text)' }} data-testid="held-subjects-line">
      {subjects.size} subject(s) on this state are held by a pending save that has not applied
      (failed, or waiting for a reply&apos;s outcome) and show their last applied data. Under{' '}
      <button
        type="button"
        className="tai-link"
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          font: 'inherit',
          cursor: 'pointer',
        }}
        onClick={() => {
          document.getElementById(PENDING_SAVES_CARD_ID)?.scrollIntoView({ behavior: 'smooth' });
        }}
      >
        Pending saves
      </button>
      , retry a failed save, or discard either kind.
    </p>
  );
}
