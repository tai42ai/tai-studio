/** Merge a partial edit into the current search, dropping keys set to `undefined`. */
export function mergeSearch<S extends object>(current: S, patch: Partial<S>): S {
  const merged = Object.entries({ ...current, ...patch }).filter(
    ([, value]) => value !== undefined,
  );
  return Object.fromEntries(merged) as S;
}
