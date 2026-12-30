/**
 * `ShareDialog` — the one share dialog of every owned record: "Share <name>", a radio
 * between everyone in the deployment and named people (with a {@link PrincipalPicker}),
 * Share / Cancel, and an Unshare danger link while the record is shared. The copy under
 * the title is the kind's own lead sentence, where it has one, then the sentence every
 * kind shares. Each write shows its own in-flight state, and while one is in flight
 * neither can start; a share or an unshare the route refuses shows the route's text in
 * the dialog, named by the write that failed.
 *
 * It is PRESENTATIONAL: the host owns the principals read and the two writes, and closes
 * the dialog when a write succeeds. Mount it only while the dialog is open.
 */
import type { ShareAudience } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { Dialog } from './dialog';
import { Field } from './field';
import { ActionButton, Button } from './primitives';
import { type PrincipalListQuery, PrincipalPicker } from './principal-picker';
import { RadioGroup } from './radio-group';
import { WriteFailure } from './write-failure';

/** The sentence every kind's share dialog carries. */
export const SHARE_NEVER_SHARED_NOTE = 'Your sessions and connections are never shared.';

const EVERYONE = 'everyone';
const NAMED = 'named';

export interface ShareDialogProps {
  /** The record's name, as the title reads it. */
  readonly name: string;
  /** Whom the record is shared with now: everyone (`*`), the principals listed, or nobody (`null`). */
  readonly sharedWith: readonly string[] | '*' | null;
  /** The kind's own first sentence of the copy, where it has one. */
  readonly lead?: string;
  /** Why the caller may not share with everyone: that choice is refused, saying so. */
  readonly everyoneRefusal?: string;
  readonly principals: PrincipalListQuery;
  readonly onShare: (audience: ShareAudience) => void;
  readonly onUnshare: () => void;
  /** The share's write. */
  readonly shareWrite: ShareWriteState;
  /** The unshare's write. */
  readonly unshareWrite: ShareWriteState;
  readonly onClose: () => void;
}

/** One write of the dialog as its host runs it. */
export interface ShareWriteState {
  /** The write is in flight. */
  readonly isPending: boolean;
  /** The write's rejection, or `null` while there is none. */
  readonly failure: unknown;
}

/** The people the record is shared with by name, or none where it is everyone's or nobody's. */
function namedPeople(sharedWith: ShareDialogProps['sharedWith']): string[] {
  return sharedWith === null || sharedWith === '*' ? [] : [...sharedWith];
}

export function ShareDialog({
  name,
  sharedWith,
  lead,
  everyoneRefusal,
  principals,
  onShare,
  onUnshare,
  shareWrite,
  unshareWrite,
  onClose,
}: ShareDialogProps): ReactNode {
  const isPending = shareWrite.isPending || unshareWrite.isPending;
  const [people, setPeople] = useState<string[]>(() => namedPeople(sharedWith));
  const [picked, setPicked] = useState(() =>
    namedPeople(sharedWith).length > 0 ? NAMED : EVERYONE,
  );
  const mode = everyoneRefusal === undefined ? picked : NAMED;
  const shareBlocked = mode === NAMED && people.length === 0;

  return (
    <Dialog
      title={`Share ${name}`}
      refreshNoun="people"
      description={
        lead === undefined ? SHARE_NEVER_SHARED_NOTE : `${lead} ${SHARE_NEVER_SHARED_NOTE}`
      }
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadioGroup
        aria-label="Share with"
        value={mode}
        onValueChange={setPicked}
        disabled={isPending}
        options={[
          { value: EVERYONE, label: 'Everyone in this deployment', refusal: everyoneRefusal },
          { value: NAMED, label: 'Named people' },
        ]}
      />
      {mode === NAMED ? (
        <Field label="People" group>
          <PrincipalPicker
            query={principals}
            value={people}
            onChange={setPeople}
            disabled={isPending}
          />
        </Field>
      ) : null}
      {shareWrite.failure != null ? (
        <WriteFailure error={shareWrite.failure} scope={`Share ${name}`} />
      ) : null}
      {unshareWrite.failure != null ? (
        <WriteFailure error={unshareWrite.failure} scope={`Unshare ${name}`} />
      ) : null}
      <div className="tai-dialog-actions">
        {sharedWith !== null ? (
          <ActionButton
            type="button"
            className="tai-link tai-link-button tai-link-danger tai-dialog-actions-start"
            disabled={isPending}
            pending={unshareWrite.isPending}
            pendingLabel="Unsharing"
            onClick={onUnshare}
          >
            Unshare
          </ActionButton>
        ) : null}
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={isPending || shareBlocked}
          pending={shareWrite.isPending}
          pendingLabel="Sharing"
          onClick={() => {
            onShare(mode === EVERYONE ? '*' : people);
          }}
        >
          Share
        </Button>
      </div>
    </Dialog>
  );
}
