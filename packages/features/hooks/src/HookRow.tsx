/**
 * One registered-hook table row: name / topic / target, the key it runs as, the
 * server-derived trigger-auth door, a condition badge and one badge per set
 * door-contract jq (start / cancel / resume / extras), its visibility, and — for its
 * owner, where their access reaches each — per-row Edit / Share… / Delete doors.
 */
import { apiRoutes, type HookParams, type TriggerAuth } from '@tai42/api-client';
import {
  Badge,
  Button,
  coversOwnerAct,
  OwnershipBadges,
  RecordTarget,
  type SessionTargetView,
  TD,
  TR,
  useCapabilities,
} from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef } from 'react';

import { describeTriggerAuth } from './trigger-auth';

export interface HookRowProps {
  readonly hook: HookParams;
  /** The session target read against the caller's sessions, on a row the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
  /** The topic's server-derived door; `undefined` renders as "Unknown". */
  readonly door: TriggerAuth | undefined;
  readonly onEdit: (hook: HookParams) => void;
  readonly onShare: (hook: HookParams) => void;
  readonly onDelete: (name: string) => void;
  /** The row a deep link points at: marked current on the accent tint, scrolled to. */
  readonly highlighted?: boolean;
}

export function HookRow({
  hook,
  session,
  door,
  onEdit,
  onShare,
  onDelete,
  highlighted = false,
}: HookRowProps): ReactNode {
  const { state } = useCapabilities();
  const canEdit = coversOwnerAct(state, hook.owner, apiRoutes.post_api_hooks);
  const canShare = coversOwnerAct(state, hook.owner, apiRoutes.post_api_hooks_name_share);
  const canDelete = coversOwnerAct(state, hook.owner, apiRoutes.delete_api_hooks_name);
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  return (
    <TR
      ref={rowRef}
      aria-current={highlighted ? 'true' : undefined}
      style={highlighted ? { background: 'var(--tai-color-accent-tint)' } : undefined}
    >
      <TD>{hook.name}</TD>
      <TD>{hook.topic}</TD>
      <TD>
        <RecordTarget record={hook} session={session} />
      </TD>
      <TD>
        <code style={{ fontSize: 'var(--tai-text-sm)' }}>{hook.runs_as ?? hook.owner}</code>
      </TD>
      <TD>
        <Badge variant="neutral">
          {door === undefined ? 'Unknown' : describeTriggerAuth(door)}
        </Badge>
      </TD>
      <TD>
        <div style={{ display: 'flex', gap: 'var(--tai-space-1)' }}>
          {hook.condition !== null ? <Badge variant="primary">condition</Badge> : null}
          {hook.start_expr !== null ? <Badge variant="neutral">start</Badge> : null}
          {hook.cancel_expr !== null ? <Badge variant="neutral">cancel</Badge> : null}
          {hook.resume_expr !== null ? <Badge variant="neutral">resume</Badge> : null}
          {hook.extras_expr !== null ? <Badge variant="neutral">extras</Badge> : null}
        </div>
      </TD>
      <TD>
        <OwnershipBadges sharedWith={hook.shared_with} enabled={hook.enabled} />
      </TD>
      <TD style={{ textAlign: 'right' }}>
        <div
          style={{
            display: 'inline-flex',
            gap: 'var(--tai-space-2)',
            justifyContent: 'flex-end',
          }}
        >
          {canEdit ? (
            <Button
              aria-label={`Edit hook ${hook.name}`}
              onClick={() => {
                onEdit(hook);
              }}
            >
              Edit
            </Button>
          ) : null}
          {canShare ? (
            <Button
              aria-label={`Share hook ${hook.name}`}
              onClick={() => {
                onShare(hook);
              }}
            >
              Share…
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant="ghost"
              aria-label={`Delete hook ${hook.name}`}
              onClick={() => {
                onDelete(hook.name);
              }}
            >
              Delete
            </Button>
          ) : null}
        </div>
      </TD>
    </TR>
  );
}
