/** The administrator's team-things sub-client: the view over named owners and its transfer, disable and enable. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import {
  teamThing,
  type TeamThingCursor,
  teamThingPage,
  transferredThing,
} from '../schemas/ownership';
import type { Transport } from './transport';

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
    // One page of every principal in `owners`; `after` is the previous page's `next`.
    listTeamThings: (
      owners: readonly string[],
      after: TeamThingCursor | null,
      signal?: AbortSignal,
    ) =>
      req(apiRoutes.get_api_ownership_team_things.path, teamThingPage, {
        signal,
        query: {
          owner: [...owners],
          after_kind: after?.kind,
          after_name: after?.name,
        },
      }),
    transferTeamThing: (kind: string, name: string, to: string) =>
      req(
        thingPath(apiRoutes.post_api_ownership_team_things_kind_name_transfer, kind, name),
        transferredThing,
        { method: 'POST', body: { to } },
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
