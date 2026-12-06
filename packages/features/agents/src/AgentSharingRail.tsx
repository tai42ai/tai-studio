/**
 * The editor rail's *Sharing*: how the agent is shared now and, for its owner, "Share…"
 * opening the share dialog. A share or an unshare that lands reloads the template and the
 * list; one the route refuses keeps the dialog open with the route's text.
 */
import type { AgentTemplate, ShareAudience } from '@tai42/api-client';
import { Button, Card, principalsQuery, ShareDialog, useApi } from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { visibilityLabel } from './agent-visibility';
import { agentsListKey, agentTemplateKey } from './keys';

/** The agent kind's lead sentence of the share dialog's copy. */
export const AGENT_SHARE_LEAD =
  'People you share with can open their own sessions from this agent.';

function AgentShareDialog({
  template,
  onClose,
}: {
  readonly template: AgentTemplate;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  const landed = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: agentTemplateKey(template.name) }),
      queryClient.invalidateQueries({ queryKey: agentsListKey }),
    ]);
    onClose();
  };
  const share = useMutation({
    mutationFn: (audience: ShareAudience) => api.shareAgent(template.name, audience),
    onSuccess: landed,
  });
  const unshare = useMutation({
    mutationFn: () => api.unshareAgent(template.name),
    onSuccess: landed,
  });
  return (
    <ShareDialog
      name={template.name}
      sharedWith={template.shared_with}
      lead={AGENT_SHARE_LEAD}
      principals={principals}
      shareWrite={{ isPending: share.isPending, failure: share.error }}
      unshareWrite={{ isPending: unshare.isPending, failure: unshare.error }}
      onShare={(audience) => {
        unshare.reset();
        share.mutate(audience);
      }}
      onUnshare={() => {
        share.reset();
        unshare.mutate();
      }}
      onClose={onClose}
    />
  );
}

export function AgentSharingRail({
  template,
  canShare,
}: {
  readonly template: AgentTemplate;
  /** The session owns the template, so "Share…" is offered. */
  readonly canShare: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="tai-stack">
        <h2 className="tai-card-title">Sharing</h2>
        <div className="tai-row">
          <span data-testid="agent-sharing">{visibilityLabel(template)}</span>
          {canShare ? (
            <>
              <span aria-hidden="true">·</span>
              <Button
                type="button"
                onClick={() => {
                  setOpen(true);
                }}
              >
                Share…
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {open && canShare ? (
        <AgentShareDialog
          template={template}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </Card>
  );
}
