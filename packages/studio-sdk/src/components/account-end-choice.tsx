/**
 * `AccountEndChoice` — the body of a dialog that removes an account: what the account
 * owns, what others use of it, and the one choice over everything it owns, keep or
 * delete. The host owns the read, the choice and the removal, and holds its confirm
 * disabled until {@link accountEndSettled}.
 */
import type { PrincipalDelete, PrincipalEnd } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { errorMessage } from '../errors';
import type { ListReadFlags } from './named-list-picker';
import { ErrorState } from './primitives';
import { RadioGroup } from './radio-group';
import { ScrollRegion } from './scroll-region';

/** What becomes of everything the account owns. */
export type OwnedChoice = NonNullable<PrincipalDelete['owned']>;

/** The subset of the end's read this body reads. */
export interface AccountEndQuery extends ListReadFlags {
  readonly data: PrincipalEnd | undefined;
}

export interface AccountEndChoiceProps {
  readonly end: AccountEndQuery;
  /** The choice picked, or `null` until one is. */
  readonly choice: OwnedChoice | null;
  readonly onChoose: (choice: OwnedChoice) => void;
  readonly disabled?: boolean;
}

const CHOICES: readonly { readonly value: OwnedChoice; readonly label: string }[] = [
  { value: 'keep', label: 'Keep them as mine' },
  { value: 'delete', label: 'Delete them — Everything that uses them fails from now on.' },
];

/** The end is read, and its choice is picked where the account owns anything. */
export function accountEndSettled(end: AccountEndQuery, choice: OwnedChoice | null): boolean {
  return end.data !== undefined && (end.data.owns.length === 0 || choice !== null);
}

function Owned({ owns }: Pick<PrincipalEnd, 'owns'>): ReactNode {
  if (owns.length === 0) return <p style={{ margin: 0 }}>Owns nothing.</p>;
  return owns.map(({ kind, noun, names }) => (
    <p key={kind} style={{ margin: 0 }}>
      Owns {names.length} {noun}
    </p>
  ));
}

function UsedByOthers({ used }: { readonly used: PrincipalEnd['used_by_others'] }): ReactNode {
  if (used.length === 0) return <p style={{ margin: 0 }}>Nothing of theirs is used by others.</p>;
  return (
    <div className="tai-stack tai-stack-2">
      <p style={{ margin: 0 }}>Used by others:</p>
      <ScrollRegion label="Used by others" axis="vertical" className="tai-holder-list">
        <ul aria-label="Used by others">
          {used.map(({ kind, noun, name, holders }) => (
            <li key={`${kind}\u0000${name}`}>
              {noun} {name} — {holders.map((holder) => holder.summary).join(', ')}
            </li>
          ))}
        </ul>
      </ScrollRegion>
    </div>
  );
}

export function AccountEndChoice({
  end,
  choice,
  onChoose,
  disabled = false,
}: AccountEndChoiceProps): ReactNode {
  if (end.isLoadingError) {
    return <ErrorState message={errorMessage(end.error)} onRetry={() => void end.refetch()} />;
  }
  if (end.data === undefined) {
    return (
      <p role="status" className="tai-muted" style={{ margin: 0 }}>
        Reading what they own…
      </p>
    );
  }
  return (
    <div className="tai-stack">
      <Owned owns={end.data.owns} />
      <UsedByOthers used={end.data.used_by_others} />
      {end.data.owns.length === 0 ? null : (
        <RadioGroup
          aria-label="What they own"
          options={CHOICES}
          // Radix reads `undefined` as uncontrolled; the empty string is no option.
          value={choice ?? ''}
          onValueChange={(value) => {
            const picked = CHOICES.find((option) => option.value === value);
            if (picked !== undefined) onChoose(picked.value);
          }}
          disabled={disabled}
        />
      )}
      <p style={{ margin: 0 }}>
        Their sessions end; their keys and private connections go; their command sandbox and its
        disks go.
      </p>
    </div>
  );
}
