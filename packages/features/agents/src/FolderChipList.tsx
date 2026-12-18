/**
 * The chosen skills or folders of a picker, each a chip reading its name then what it takes, with
 * remove; the section's empty line while none is chosen.
 */
import { CloseIcon } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** One chosen skill or folder as its chip shows it. */
export interface FolderChip {
  readonly key: string;
  readonly name: string;
  readonly reading: string;
  /** The remove button's accessible name. */
  readonly removeLabel: string;
  readonly onRemove: () => void;
}

export interface FolderChipListProps {
  /** The list's accessible name. */
  readonly title: string;
  readonly empty: string;
  readonly chips: readonly FolderChip[];
  readonly disabled: boolean;
}

export function FolderChipList({ title, empty, chips, disabled }: FolderChipListProps): ReactNode {
  if (chips.length === 0) {
    return <p className="tai-muted">{empty}</p>;
  }
  return (
    <div className="tai-row" role="list" aria-label={title}>
      {chips.map((chip) => (
        <span key={chip.key} role="listitem" className="tai-chip tai-chip-static">
          <span className="tai-mono">{chip.name}</span>
          <span className="tai-muted">{chip.reading}</span>
          <button
            type="button"
            className="tai-icon-btn"
            aria-label={chip.removeLabel}
            disabled={disabled}
            onClick={chip.onRemove}
          >
            <CloseIcon />
          </button>
        </span>
      ))}
    </div>
  );
}
