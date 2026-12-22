/**
 * The editor rail's *Sharing*: how the agent is shared now and, for its owner, where their
 * access reaches it, "Share…" opening the share dialog. A share or an unshare that lands reloads
 * the template and the list; one the route refuses keeps the dialog open with the route's text,
 * and once the dialog is gone goes to the page's `ends`.
 */
import type { AgentTemplate } from '@tai42/api-client';
import {
  Button,
  Card,
  RecordShareDialog,
  shareRefusalLine,
  useApi,
  useOpenDialog,
  visibilityLabel,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { agentsListKey, agentTemplateKey } from './keys';

/** The agent kind's lead sentence of the share dialog's copy. */
export const AGENT_SHARE_LEAD =
  'People you share with can open their own sessions from this agent.';

function AgentShareDialog({
  template,
  onFailed,
  onClose,
}: {
  readonly template: AgentTemplate;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={template.name}
      sharedWith={template.shared_with}
      lead={AGENT_SHARE_LEAD}
      share={(audience) => api.shareAgent(template.name, { with: audience })}
      unshare={() => api.unshareAgent(template.name)}
      onLanded={() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: agentTemplateKey(template.name) }),
          queryClient.invalidateQueries({ queryKey: agentsListKey }),
        ])
      }
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `agent ${template.name}`));
      }}
      onClose={onClose}
    />
  );
}

export function AgentSharingRail({
  template,
  canShare,
  ends,
}: {
  readonly template: AgentTemplate;
  /** "Share…" is offered: the session owns the template and its access reaches the share. */
  readonly canShare: boolean;
  readonly ends: WriteLineEnds;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly kind: 'share' }>();
  const { dialog } = dialogs;
  return (
    <Card>
      <div className="tai-stack">
        <h2 className="tai-card-title">Sharing</h2>
        <div className="tai-row">
          <span data-testid="agent-sharing">{visibilityLabel(template.shared_with)}</span>
          {canShare ? (
            <>
              <span aria-hidden="true">·</span>
              <Button
                type="button"
                onClick={() => {
                  ends.opened();
                  dialogs.open({ kind: 'share' });
                }}
              >
                Share…
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {dialog !== null && canShare ? (
        <AgentShareDialog
          key={dialogs.key}
          template={template}
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
