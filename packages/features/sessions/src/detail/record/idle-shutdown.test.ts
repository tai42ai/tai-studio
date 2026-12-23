import { expect, it } from 'vitest';

import { idleShutdownWords } from './idle-shutdown';

it.each([
  [1, '1 second'],
  [45, '45 seconds'],
  [60, '1 minute'],
  [600, '10 minutes'],
  [640, '11 minutes'],
])('words %i seconds', (seconds, words) => {
  expect(idleShutdownWords(seconds)).toBe(words);
});
