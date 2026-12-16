/**
 * One registered-hook table row: name / topic / target, the key it runs as, the
 * server-derived trigger-auth door, a condition badge and one badge per set
 * door-contract jq (start / cancel / resume / extras), its visibility, and — for its
 * owner — per-row Edit / Share… / Delete doors.
 */
import type { HookParams, TriggerAuth } from '@tai42/api-client';
import {
  Badge,
  Button,
  OwnershipBadges,
  RecordTarget,
  type SessionTargetView,
  TD,
  TR,
} from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef } from 'react';

import { describeTriggerAuth } from './trigger-auth';

export interface HookRowProps {
  readonly hook: HookParams;
  /** The session target read against the caller's sessions, on a row the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
  /** The topic's server-derived door; `undefined` renders as "Unknown". */
  readonly door: TriggerAuth | undefined;
  /** The caller owns the hook: its edit, share and delete are offered. */
  readonly owned: boolean;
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
  owned,
  onEdit,
  onShare,
  onDelete,
  highlighted = false,
}: HookRowProps): ReactNode {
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
        {owned ? (
          <div
            style={{
              display: 'inline-flex',
              gap: 'var(--tai-space-2)',
              justifyContent: 'flex-end',
            }}
          >
            <Button
              aria-label={`Edit hook ${hook.name}`}
              onClick={() => {
                onEdit(hook);
              }}
            >
              Edit
            </Button>
            <Button
              aria-label={`Share hook ${hook.name}`}
              onClick={() => {
                onShare(hook);
              }}
            >
              Share…
            </Button>
            <Button
              variant="ghost"
              aria-label={`Delete hook ${hook.name}`}
              onClick={() => {
                onDelete(hook.name);
              }}
            >
              Delete
            </Button>
          </div>
        ) : null}
      </TD>
    </TR>
  );
}
