/**
 * One conversation-route row: its name (a link that drills into the route's
 * threads), the door it listens on, the identity that medium reaches us at, its
 * target, its visibility, and — for its owner — the write-gated Edit / Share… /
 * Delete actions. Every server-supplied value renders as escaped React text; no route
 * field is interpreted as markup.
 */
import { type ConversationRouteView, doorChannel } from '@tai42/api-client';
import { AppLink, Badge, Button, OwnershipBadges, TD, TR } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EMPTY_PLACEHOLDER } from './format';
import type { SessionTargetView } from './session-target';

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

/**
 * The row's target: an agent or a tool by name; a session as its agent and version —
 * Closed once it has ended, and Closed alone once the retention has removed it — or,
 * where it is not the caller's (a route transferred to them), "another person's" with
 * Needs your session. A route the caller does not own names its session target alone:
 * its owner's sessions are nothing the caller reads.
 */
function RouteTarget({
  route,
  session,
}: {
  readonly route: ConversationRouteView;
  readonly session: SessionTargetView | null;
}): ReactNode {
  if (route.target_kind !== 'session') {
    return <span className="tai-mono">{`${route.target_kind}: ${route.target_name}`}</span>;
  }
  if (session === null) return <span>Session</span>;
  if (session.kind === 'removed') {
    return (
      <span className="tai-row">
        <span>Session</span>
        <Badge variant="neutral">Closed</Badge>
      </span>
    );
  }
  if (session.kind === 'another') {
    return (
      <span className="tai-row">
        <span>Session · another person&rsquo;s</span>
        <Badge variant="warning">Needs your session</Badge>
      </span>
    );
  }
  return (
    <span className="tai-row">
      <span>{`Session · ${session.label}`}</span>
      {session.closed ? <Badge variant="neutral">Closed</Badge> : null}
    </span>
  );
}

export function RouteRow({
  route,
  session,
  owned,
  canWrite,
  canDelete,
  onEdit,
  onShare,
  onDelete,
}: {
  readonly route: ConversationRouteView;
  /** The session target read against the caller's sessions, on a route the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
  /** The caller owns the route: its edit, share and delete are offered. */
  readonly owned: boolean;
  readonly canWrite: boolean;
  readonly canDelete: boolean;
  readonly onEdit: () => void;
  readonly onShare: () => void;
  readonly onDelete: () => void;
}): ReactNode {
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
        <span className="tai-mono">{route.our_identity ?? EMPTY_PLACEHOLDER}</span>
      </TD>
      <TD>
        <RouteTarget route={route} session={session} />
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
          {owned && canWrite ? (
            <Button aria-label={`Edit route ${route.route_name}`} onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {owned ? (
            <Button aria-label={`Share route ${route.route_name}`} onClick={onShare}>
              Share…
            </Button>
          ) : null}
          {owned && canDelete ? (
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
