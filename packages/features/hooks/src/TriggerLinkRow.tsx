/**
 * One trigger-link table row: name, topic, the key it runs as, the trigger-auth door,
 * expiry, a params indicator, the token hash prefix, its visibility and — for its
 * owner, where their access reaches each — "Share…" and the revoke. The raw token is never
 * shown — only its hash prefix.
 */
import { apiRoutes, type TriggerLinkRecord } from '@tai42/api-client';
import {
  Badge,
  Button,
  coversOwnerAct,
  OwnershipBadges,
  TD,
  TR,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { formatExpiry } from './expiry';
import { describeTriggerAuth } from './trigger-auth';

/** A link carries params when `tool_kwargs` is a NON-EMPTY object; `{}` and `null`
 * both read as param-less. */
function hasParams(record: TriggerLinkRecord): boolean {
  return record.tool_kwargs !== null && Object.keys(record.tool_kwargs).length > 0;
}

export interface TriggerLinkRowProps {
  readonly record: TriggerLinkRecord;
  readonly onShare: (record: TriggerLinkRecord) => void;
  readonly onRevoke: (name: string) => void;
}

export function TriggerLinkRow({ record, onShare, onRevoke }: TriggerLinkRowProps): ReactNode {
  const { state } = useCapabilities();
  const canShare = coversOwnerAct(
    state,
    record.owner,
    apiRoutes.post_api_hooks_trigger_links_name_share,
  );
  const canRevoke = coversOwnerAct(
    state,
    record.owner,
    apiRoutes.delete_api_hooks_trigger_links_name,
  );
  return (
    <TR>
      <TD>{record.name}</TD>
      <TD>{record.topic}</TD>
      <TD>
        <code style={{ fontSize: 'var(--tai-text-sm)' }}>{record.runs_as ?? record.owner}</code>
      </TD>
      <TD>
        <Badge variant="neutral">{describeTriggerAuth(record.trigger_auth)}</Badge>
      </TD>
      <TD>{formatExpiry(record.expires_at, { nullLabel: 'Permanent' })}</TD>
      <TD>{hasParams(record) ? <Badge variant="neutral">params</Badge> : null}</TD>
      <TD>
        <code style={{ fontSize: 'var(--tai-text-sm)' }}>{record.token_hash_prefix}</code>
      </TD>
      <TD>
        <OwnershipBadges sharedWith={record.shared_with} enabled={record.enabled} />
      </TD>
      <TD style={{ textAlign: 'right' }}>
        {canShare ? (
          <Button
            aria-label={`Share trigger link ${record.name}`}
            onClick={() => {
              onShare(record);
            }}
          >
            Share…
          </Button>
        ) : null}
        {canRevoke ? (
          <Button
            variant="ghost"
            aria-label={`Revoke trigger link ${record.name}`}
            onClick={() => {
              onRevoke(record.name);
            }}
          >
            Revoke
          </Button>
        ) : null}
      </TD>
    </TR>
  );
}
