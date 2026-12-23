import { describe, expect, it } from 'vitest';

import { API_ROUTE_DOOR, channelDoor, doorChannel, isChannelRoute } from './route-door';

describe('a route door name', () => {
  it('names the api door as the route schema declares it', () => {
    expect(API_ROUTE_DOOR).toBe('api:conversations-messages');
  });

  it("round-trips a channel's door name", () => {
    expect(channelDoor('sms')).toBe('channel:sms');
    expect(doorChannel(channelDoor('sms'))).toBe('sms');
  });

  it('names no channel for the api door', () => {
    expect(doorChannel(API_ROUTE_DOOR)).toBeNull();
  });
});

describe('isChannelRoute', () => {
  it('tells a channel route from an api route by its door', () => {
    expect(isChannelRoute({ door: 'channel:sms' })).toBe(true);
    expect(isChannelRoute({ door: API_ROUTE_DOOR })).toBe(false);
  });
});
