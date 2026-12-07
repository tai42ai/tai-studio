/**
 * The share and unshare acts of the owned kinds whose records are named by one path
 * parameter — an agent, a preset, a stored file, a schedule, a hook, a trigger link and
 * a conversation route — through one pair of calls keyed by the kind.
 */
import { apiRoutes, buildPath } from '../generated/api-routes';
import * as openapi from '../generated/openapi-schemas';
import { type ShareAudience, sharedRecord } from '../schemas/sharing';
import type { Transport } from './transport';

/** The kinds whose share acts these calls reach. */
export type ShareableKind =
  'agent' | 'preset' | 'file' | 'schedule' | 'hook' | 'trigger_link' | 'route';

/** Each kind's two routes, the parameter that names its record, and its answer's schema. */
const SHARE_ROUTES = {
  agent: {
    share: apiRoutes.post_api_agents_name_share,
    unshare: apiRoutes.post_api_agents_name_unshare,
    param: 'name',
    answer: sharedRecord,
  },
  preset: {
    share: apiRoutes.post_api_presets_name_share,
    unshare: apiRoutes.post_api_presets_name_unshare,
    param: 'name',
    answer: sharedRecord,
  },
  file: {
    share: apiRoutes.post_api_storage_resources_resource_id_share,
    unshare: apiRoutes.post_api_storage_resources_resource_id_unshare,
    param: 'resource_id',
    answer: sharedRecord,
  },
  schedule: {
    share: apiRoutes.post_api_schedules_schedule_name_share,
    unshare: apiRoutes.post_api_schedules_schedule_name_unshare,
    param: 'schedule_name',
    answer: openapi.opaqueJson,
  },
  hook: {
    share: apiRoutes.post_api_hooks_name_share,
    unshare: apiRoutes.post_api_hooks_name_unshare,
    param: 'name',
    answer: sharedRecord,
  },
  trigger_link: {
    share: apiRoutes.post_api_hooks_trigger_links_name_share,
    unshare: apiRoutes.post_api_hooks_trigger_links_name_unshare,
    param: 'name',
    answer: sharedRecord,
  },
  route: {
    share: apiRoutes.post_api_conversations_route_name_share,
    unshare: apiRoutes.post_api_conversations_route_name_unshare,
    param: 'route_name',
    answer: sharedRecord,
  },
} as const;

export function shareClient(t: Transport) {
  const { req } = t;
  return {
    shareRecord: (kind: ShareableKind, name: string, audience: ShareAudience) => {
      const route = SHARE_ROUTES[kind];
      return req(buildPath(route.share.path, { [route.param]: name }), route.answer, {
        method: 'POST',
        body: { with: audience },
      });
    },
    unshareRecord: (kind: ShareableKind, name: string) => {
      const route = SHARE_ROUTES[kind];
      return req(buildPath(route.unshare.path, { [route.param]: name }), route.answer, {
        method: 'POST',
      });
    },
  };
}
