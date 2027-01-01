import { expect, it } from 'vitest';

import { sessionSearch } from './session-search';

it("addresses a session's page on the Sessions tab", () => {
  expect(sessionSearch('ses-1')).toEqual({ tab: 'sessions', session: 'ses-1' });
});
