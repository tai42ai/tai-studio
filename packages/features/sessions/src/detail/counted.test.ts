import { expect, it } from 'vitest';

import { counted } from './counted';

it.each([
  [0, '0 minutes'],
  [1, '1 minute'],
  [2, '2 minutes'],
])('counts %i as "%s"', (count, words) => {
  expect(counted(count, 'minute')).toBe(words);
});
