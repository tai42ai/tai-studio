import { ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { detailRefusal } from './refusal';

const gone = new ApiError('no session', 404);

describe('detailRefusal', () => {
  it.each([
    ["the record's 404", gone, { state: 'live' }, gone],
    ["the stream's refusal", null, { state: 'refused', error: gone }, gone],
    ['no other failure of the record', new ApiError('away', 503), { state: 'live' }, null],
    ['no failure that is not the server’s', new Error('offline'), { state: 'live' }, null],
    ['nothing while both hold', null, { state: 'live' }, null],
  ] as const)('is %s', (_name, recordError, connection, expected) => {
    expect(detailRefusal(recordError, connection)).toBe(expected);
  });
});
