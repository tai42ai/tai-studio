/**
 * The chosen skills and folders of the agent editor's skill-and-folder picker, each a chip
 * reading its name then what it takes, with remove; the section's empty line while none is chosen.
 */
import { ActionButton, CloseIcon, useFocusAfterRemove } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** One chosen skill or folder as its chip shows it. */
export interface SkillAndFolderChip {
  readonly key: string;
  readonly name: string;
  readonly reading: string;
  /** The remove button's accessible name. */
  readonly removeLabel: string;
  readonly onRemove: () => void;
}

export interface SkillAndFolderChipListProps {
  /** The list's accessible name. */
  readonly title: string;
  readonly empty: string;
  readonly chips: readonly SkillAndFolderChip[];
  readonly disabled: boolean;
}

export function SkillAndFolderChipList({
  title,
  empty,
  chips,
  disabled,
}: SkillAndFolderChipListProps): ReactNode {
  const focus = useFocusAfterRemove(chips.map((_, position) => position));
  if (chips.length === 0) {
    return <p className="tai-muted">{empty}</p>;
  }
  return (
    <div className="tai-row" role="list" aria-label={title}>
      {chips.map((chip, position) => (
        <span key={chip.key} role="listitem" className="tai-chip tai-chip-static">
          <span className="tai-mono">{chip.name}</span>
          <span className="tai-muted">{chip.reading}</span>
          <ActionButton
            ref={focus.removeRef(position)}
            type="button"
            className="tai-icon-btn"
            aria-label={chip.removeLabel}
            disabled={disabled}
            onClick={() => {
              focus.removed(position);
              chip.onRemove();
            }}
          >
            <CloseIcon />
          </ActionButton>
        </span>
      ))}
    </div>
  );
}
