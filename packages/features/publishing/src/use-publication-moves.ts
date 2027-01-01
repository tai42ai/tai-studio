/**
 * Where a landed rename or delete takes the page that shows the publication: a rename to its
 * new name, the unsaved settings kept; a delete away from it, its cards gone first.
 */
import { useLeaveWhereStillOn } from '@tai42/studio-sdk';
import { useState } from 'react';
import { flushSync } from 'react-dom';

interface Move {
  readonly from: string;
  /** The new name; `null` for a delete. */
  readonly to: string | null;
}

/** A landed move, with the key of the cards it found. */
interface LandedMove extends Move {
  readonly cardsKey: string;
}

export interface PublicationMovesOptions {
  /** The publication the address names. */
  readonly name: string;
  readonly onRenamed: (newName: string) => void;
  readonly onDeleted: () => void;
}

export interface PublicationMoves {
  readonly renamed: (from: string, to: string) => void;
  readonly deleted: (from: string) => void;
  /** The publication `name` is not there any more, and the page is about to leave it. */
  readonly leaving: 'rename' | 'delete' | null;
  /** `name` is the new name of the publication the page showed before. */
  readonly arrived: boolean;
  /** Keys the cards: one publication's stay through its rename. */
  readonly cardsKey: string;
}

const sameFrom = (a: Move, b: Move): boolean => a.from === b.from;

export function usePublicationMoves({
  name,
  onRenamed,
  onDeleted,
}: PublicationMovesOptions): PublicationMoves {
  const [move, setMove] = useState<LandedMove | null>(null);
  const arrived = move?.to === name;
  const cardsKey = arrived ? move.cardsKey : name;
  const follow = useLeaveWhereStillOn<Move>(
    { from: name, to: null },
    ({ from, to }) => {
      // Drop the unsaved edits' guard before the page moves: it asks about leaving them behind.
      flushSync(() => {
        setMove({ from, to, cardsKey });
      });
      if (to === null) onDeleted();
      else onRenamed(to);
    },
    sameFrom,
  );
  const leaving = move?.from !== name ? null : move.to === null ? 'delete' : 'rename';
  return {
    renamed: (from, to) => {
      follow({ from, to });
    },
    deleted: (from) => {
      follow({ from, to: null });
    },
    leaving,
    arrived,
    cardsKey,
  };
}
