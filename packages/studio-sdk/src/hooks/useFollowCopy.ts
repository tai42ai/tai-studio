import { useState } from 'react';

/**
 * Follow the copy a form is seeded from (React's adjust-state-on-prop-change pattern): during
 * render, when `copy` moved since the copy last taken, compared by value, and `holds` does not
 * hold the form against the copy taken, `take(copy)` runs and `copy` becomes the copy taken.
 * Returns the copy taken.
 */
export function useFollowCopy<T>(
  copy: T,
  holds: (taken: T) => boolean,
  take: (copy: T) => void,
): T {
  const serialized = JSON.stringify(copy);
  const [taken, setTaken] = useState({ copy, serialized });
  if (taken.serialized !== serialized && !holds(taken.copy)) {
    setTaken({ copy, serialized });
    take(copy);
  }
  return taken.copy;
}
