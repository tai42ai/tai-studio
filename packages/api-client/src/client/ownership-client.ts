/** The administrator's team-things sub-client: the view over named owners and its transfer, disable and enable. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import {
  teamThing,
  teamThingPage,
  type TeamThingTransfer,
  transferredThing,
} from '../schemas/ownership';
import type { Transport } from './transport';

/** Whose team things a page lists, of one kind or of all. */
export interface TeamThingsQuery {
  readonly owner: readonly string[];
  readonly kind?: string;
  /** The previous page's `next`, its kind here and its name in `after_name`: both or neither. */
  readonly after_kind?: string;
  readonly after_name?: string;
}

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
  };
}
