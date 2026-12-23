/** A conversation route's door name: the api door, or `channel:<channel>` for a channel. */
import * as openapi from './generated/openapi-schemas';

/** The api door's name: a route on it delivers by signed callback. */
export const API_ROUTE_DOOR = openapi.apiConversationRouteView.shape.door.value;

/** The prefix of a channel door's name, `channel:<channel>`. */
export const CHANNEL_DOOR_PREFIX = 'channel:';

/** The door name of the channel registered as `channel`. */
export function channelDoor(channel: string): string {
  return `${CHANNEL_DOOR_PREFIX}${channel}`;
}

/** The channel a `channel:<channel>` door names, or `null` for any other door. */
export function doorChannel(door: string): string | null {
  return door.startsWith(CHANNEL_DOOR_PREFIX) ? door.slice(CHANNEL_DOOR_PREFIX.length) : null;
}

/** Whether a route is on a channel's door: any door but the api door. */
export function isChannelRoute<R extends { readonly door: string }>(
  route: R,
): route is Exclude<R, { readonly door: typeof API_ROUTE_DOOR }> {
  return route.door !== API_ROUTE_DOOR;
}
