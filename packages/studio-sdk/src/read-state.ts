/**
 * The state of a read, on its two independent axes: `status` says what the read last came to,
 * `fetchStatus` what it is doing now. A read that holds data keeps `success` or `error` while
 * it is fetched again or paused offline.
 */
export interface ReadState {
  readonly status: 'pending' | 'error' | 'success';
  readonly fetchStatus: 'fetching' | 'paused' | 'idle';
}

/** A copy that was read and is at rest: the one a write of the whole document may trust. */
export function isSettledRead(read: ReadState): boolean {
  return read.status === 'success' && read.fetchStatus === 'idle';
}

/** A read that failed and is not being retried, whether or not it holds an earlier copy. */
export function isFailedRead(read: ReadState): boolean {
  return read.status === 'error' && read.fetchStatus === 'idle';
}
