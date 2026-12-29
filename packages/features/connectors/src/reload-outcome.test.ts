/** Whether a reload leaves anything to report. */
import { describe, expect, it } from 'vitest';

import { reloadOutcome, unsettledReload } from './reload-outcome';
import { installReceipt } from './test-utils';

const { reload } = installReceipt();

describe('reloadOutcome', () => {
  it('is settled where every worker runs the change', () => {
    expect(reloadOutcome(reload).settled).toBe(true);
  });

  it('is not settled while a worker awaits a respawn', () => {
    const awaiting = [{ name: 'serve-a', keys: ['TAI_KEY'] }];
    expect(reloadOutcome({ ...reload, awaiting_respawn: awaiting }).settled).toBe(false);
  });

  it('is not settled where the config store kept its write open', () => {
    const outcome = reloadOutcome({ ...reload, span_release_error: 'release failed' });
    expect(outcome.settled).toBe(false);
    expect(outcome.summary?.spanReleaseError).toBe('release failed');
  });

  it('is not settled where a worker did not apply it', () => {
    const outcome = reloadOutcome({
      ...reload,
      fanout: {
        mode: 'fleet',
        op: 'reload_config',
        reachable: true,
        local_only: false,
        error: null,
        results: [
          { name: 'serve-b', outcome: 'departed', payload: null, error: null, detail: 'left' },
        ],
      },
    });
    expect(outcome.settled).toBe(false);
    expect(outcome.summary?.failures.map((failure) => failure.name)).toEqual(['serve-b']);
  });
});

describe('unsettledReload', () => {
  it('is null where no reload ran, and where it settled', () => {
    expect(unsettledReload(null)).toBeNull();
    expect(unsettledReload(reload)).toBeNull();
  });

  it('is the reload that leaves something to say', () => {
    const short = { ...reload, awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }] };
    expect(unsettledReload(short)).toBe(short);
  });
});
