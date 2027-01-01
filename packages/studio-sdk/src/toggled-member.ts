/** A copy of `set` with `member` in it, or out of it. */
export function toggledMember<T>(set: ReadonlySet<T>, member: T, isIn: boolean): Set<T> {
  const next = new Set(set);
  if (isIn) next.add(member);
  else next.delete(member);
  return next;
}
