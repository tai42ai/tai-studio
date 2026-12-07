import { describe, expect, it } from 'vitest';

import { isFailedRead, isSettledRead, type ReadState } from './read-state';

const STATUSES: readonly ReadState['status'][] = ['pending', 'error', 'success'];
const FETCH_STATUSES: readonly ReadState['fetchStatus'][] = ['fetching', 'paused', 'idle'];
const PAIRS: readonly ReadState[] = STATUSES.flatMap((status) =>
  FETCH_STATUSES.map((fetchStatus) => ({ status, fetchStatus })),
);

describe('the state of a read', () => {
  it.each(PAIRS)('$status / $fetchStatus is settled only as success / idle', (read) => {
    expect(isSettledRead(read)).toBe(read.status === 'success' && read.fetchStatus === 'idle');
  });

  it.each(PAIRS)('$status / $fetchStatus is failed only as error / idle', (read) => {
    expect(isFailedRead(read)).toBe(read.status === 'error' && read.fetchStatus === 'idle');
  });
});
