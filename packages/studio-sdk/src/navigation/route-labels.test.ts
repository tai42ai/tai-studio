import { describe, expect, it } from 'vitest';

import { isPageToken, noPageLabel, ROUTE_LABELS } from './route-labels';

describe('the route labels', () => {
  it('labels the Sessions, Connectors, My things and Doors pages', () => {
    expect(ROUTE_LABELS.sessions).toBe('Sessions');
    expect(ROUTE_LABELS.connectors).toBe('Connectors');
    expect(ROUTE_LABELS.myThings).toBe('My things');
    expect(ROUTE_LABELS.doors).toBe('Doors');
  });

  it('holds a page token and refuses login, authorize, an unknown token and an inherited key', () => {
    expect(isPageToken('hooks')).toBe(true);
    expect(isPageToken('login')).toBe(false);
    expect(isPageToken('authorize')).toBe(false);
    expect(isPageToken('relayLines')).toBe(false);
    expect(isPageToken('sessions')).toBe(true);
    expect(isPageToken('toString')).toBe(false);
  });

  it('names a token the Studio holds no page for as the token with " (no page)"', () => {
    expect(noPageLabel('relayLines')).toBe('relayLines (no page)');
  });
});
