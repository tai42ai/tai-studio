/**
 * One conversation-route row: its name (a link that drills into the route's
 * threads), the door it listens on, the identity that medium reaches us at (badged
 * where its owner cannot use the connection behind it), its target, the key it runs as,
 * its overlap policy, its visibility, and — for its owner — the write-gated Edit / Share… /
 * Delete actions. Every server-supplied value renders as escaped React text; no route
 * field is interpreted as markup.
 */
import { apiRoutes, type ConversationRouteView, doorChannel } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  badgeTriggerStyle,
  Button,
  coversOwnerAct,
  OwnershipBadges,
  RecordTarget,
  RunsAs,
  type SessionTargetView,
  TD,
  Tooltip,
  TR,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EMPTY_PLACEHOLDER } from './format';

/** The accessible name of a route row's link; the return-focus target after Back. */
export function routeRowLabel(routeName: string): string {
  return `Open route ${routeName}`;
}

/** The default overlap policy runs one turn per message and leaves the payload unchanged, so a route on it shows no summary. */
const OVERLAP_DEFAULTS = { running: 'continue', deliver: 'one', settle_seconds: 0 } as const;

/**
 * A one-line summary of a route's overlap policy carrying ONLY the parts that differ
 * from the default (`running: cancel · deliver: all · settle: 5s`), or `null` when the
 * policy IS the default — the row then shows the empty placeholder.
 */
function routeOverlapSummary(overlap: ConversationRouteView['overlap']): string | null {
  const parts: string[] = [];
  if (overlap.running !== OVERLAP_DEFAULTS.running) parts.push(`running: ${overlap.running}`);
  if (overlap.deliver !== OVERLAP_DEFAULTS.deliver) parts.push(`deliver: ${overlap.deliver}`);
  if (overlap.settle_seconds !== OVERLAP_DEFAULTS.settle_seconds) {
    parts.push(`settle: ${String(overlap.settle_seconds)}s`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function RouteRow({
  route,
  session,
  onEdit,
  onShare,
  onDelete,
}: {
  readonly route: ConversationRouteView;
  /** The session target read against the caller's sessions, on a route the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
  readonly onEdit: () => void;
  readonly onShare: () => void;
  readonly onDelete: () => void;
}): ReactNode {
  const { state } = useCapabilities();
  const mayAct = (act: Parameters<typeof coversOwnerAct>[2]): boolean =>
    coversOwnerAct(state, route.owner, act);
  // Served on the owner's view alone.
  const refusal = route.connection?.refusal ?? null;
  return (
    <TR>
      <TD>
        <AppLink
          to="conversations"
          search={{ route: route.route_name }}
          className="tai-table-id"
          aria-label={routeRowLabel(route.route_name)}
        >
          {route.route_name}
        </AppLink>
      </TD>
      <TD>
        <Badge>{doorChannel(route.door) ?? 'api'}</Badge>
      </TD>
      <TD>
        <span className="tai-row">
          <span className="tai-mono">{route.our_identity ?? EMPTY_PLACEHOLDER}</span>
          {refusal !== null ? (
            <Tooltip content={refusal}>
              <button type="button" style={badgeTriggerStyle}>
                <Badge variant="warning">Needs your connection</Badge>
              </button>
            </Tooltip>
          ) : null}
        </span>
      </TD>
      <TD>
        <RecordTarget record={route} session={session} />
      </TD>
      <TD>
        <RunsAs runsAs={route.runs_as} owner={route.owner} />
      </TD>
      <TD>
        <span className="tai-mono">{routeOverlapSummary(route.overlap) ?? EMPTY_PLACEHOLDER}</span>
      </TD>
      <TD>
        <OwnershipBadges sharedWith={route.shared_with} enabled={route.enabled} />
      </TD>
      <TD style={{ textAlign: 'right' }}>
        <div
          style={{ display: 'inline-flex', gap: 'var(--tai-space-2)', justifyContent: 'flex-end' }}
        >
          {mayAct(apiRoutes.post_api_conversations_route_name) ? (
            <Button aria-label={`Edit route ${route.route_name}`} onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {mayAct(apiRoutes.post_api_conversations_route_name_share) ? (
            <Button aria-label={`Share route ${route.route_name}`} onClick={onShare}>
              Share…
            </Button>
          ) : null}
          {mayAct(apiRoutes.delete_api_conversations_route_name) ? (
            <Button
              variant="ghost"
              aria-label={`Delete route ${route.route_name}`}
              onClick={onDelete}
            >
              Delete
            </Button>
          ) : null}
        </div>
      </TD>
    </TR>
  );
}
