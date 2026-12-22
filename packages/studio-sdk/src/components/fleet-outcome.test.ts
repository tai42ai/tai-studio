/** Whether a change's fleet outcome holds anything to report. */
import type { FleetReportSummary } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { hasFleetOutcome } from './fleet-outcome';

const CONVERGED: FleetReportSummary = {
  status: 'converged',
  note: null,
  failures: [],
  error: null,
  awaiting: [],
  restartsPending: [],
  reloadsUnconfirmed: [],
  spanReleaseError: null,
};
const ROLL = { recycle: [], fresh: [], recycle_stopped: null };

describe('hasFleetOutcome', () => {
  it('is false for a converged reply and for no reply', () => {
    expect(hasFleetOutcome(CONVERGED, null)).toBe(false);
    expect(hasFleetOutcome(null, null)).toBe(false);
  });

  it.each<[string, Partial<FleetReportSummary>]>([
    [
      'a worker that did not converge',
      {
        status: 'degraded',
        failures: [{ name: 'serve-a', outcome: 'missing', message: null, withheld: false }],
      },
    ],
    ['an unreachable bus', { status: 'unreachable', error: 'bus down' }],
    ['a write span not released', { spanReleaseError: 'release failed' }],
    [
      'a worker awaiting a respawn',
      { awaiting: [{ name: 'serve-a', keys: ['TAI_KEY'], reading: 'restartable' }] },
    ],
  ])('is true for %s', (_case, over) => {
    expect(hasFleetOutcome({ ...CONVERGED, ...over }, null)).toBe(true);
  });

  it('is true for a roll, whatever the summary', () => {
    expect(hasFleetOutcome(CONVERGED, ROLL)).toBe(true);
    expect(hasFleetOutcome(null, ROLL)).toBe(true);
  });
});
