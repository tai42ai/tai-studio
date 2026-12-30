/**
 * The ownership sub-client: the administrator's team-things view over named owners with its
 * transfer, disable and enable, and the caller's own things with their share.
 */
import { z } from 'zod';

import { apiRoutes, buildPath } from '../generated/api-routes';
import {
  myThingsPage,
  teamThing,
  teamThingPage,
  type TeamThingTransfer,
  transferredThing,
} from '../schemas/ownership';
import type { ShareRequest } from '../schemas/sharing';
import type { Transport } from './transport';

/** Whose team things a page lists, of one kind or of all. */
export interface TeamThingsQuery {
  readonly owner: readonly string[];
  readonly kind?: string;
  /** The previous page's `next`, its kind here and its name in `after_name`: both or neither. */
  readonly after_kind?: string;
  readonly after_name?: string;
}

/** Which of the caller's own things a page lists: one kind's or every kind's. */
export interface MyThingsQuery {
  readonly kind?: string;
  /** The previous page's `next`, its kind here and its name in `after_name`: both or neither. */
  readonly after_kind?: string;
  readonly after_name?: string;
}

/** A share's answer by path: each kind answers a view of its own. */
const sharedThing = z.record(z.string(), z.unknown());

export function ownershipClient(t: Transport) {
  const { req } = t;
  const thingPath = (
    route:
      | typeof apiRoutes.post_api_ownership_team_things_kind_name_transfer
      | typeof apiRoutes.post_api_ownership_team_things_kind_name_disable
      | typeof apiRoutes.post_api_ownership_team_things_kind_name_enable,
    kind: string,
    name: string,
  ) => buildPath(route.path, { kind, name });
  return {
    listTeamThings: (query: TeamThingsQuery, signal?: AbortSignal) =>
      req(apiRoutes.get_api_ownership_team_things.path, teamThingPage, {
        query: { ...query, owner: [...query.owner] },
        signal,
      }),
    transferTeamThing: (kind: string, name: string, body: TeamThingTransfer) =>
      req(
        thingPath(apiRoutes.post_api_ownership_team_things_kind_name_transfer, kind, name),
        transferredThing,
        { method: 'POST', body },
      ),
    disableTeamThing: (kind: string, name: string) =>
      req(
        thingPath(apiRoutes.post_api_ownership_team_things_kind_name_disable, kind, name),
        teamThing,
        { method: 'POST' },
      ),
    enableTeamThing: (kind: string, name: string) =>
      req(
        thingPath(apiRoutes.post_api_ownership_team_things_kind_name_enable, kind, name),
        teamThing,
        { method: 'POST' },
      ),
    listMyThings: (query: MyThingsQuery = {}, signal?: AbortSignal) =>
      req(apiRoutes.get_api_ownership_my_things.path, myThingsPage, {
        query: { ...query },
        signal,
      }),
    // `path` is the row's own `share_path` or `unshare_path`, sent as the server gave it.
    shareMyThing: (path: string, body: ShareRequest) =>
      req(path, sharedThing, { method: 'POST', body }),
    unshareMyThing: (path: string) => req(path, sharedThing, { method: 'POST' }),
  };
}
