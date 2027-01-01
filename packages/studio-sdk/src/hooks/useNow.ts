import { useSyncExternalStore } from 'react';

/** The clock tells no one that it moved: a render reads where it stands. */
const subscribe = () => () => undefined;
const thisSecond = (): number => Math.floor(Date.now() / 1000) * 1000;

/** The time of this render in epoch milliseconds, to the second. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, thisSecond);
}
