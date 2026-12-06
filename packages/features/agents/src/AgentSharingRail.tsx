/**
 * The editor rail's *Sharing*: how the agent is shared now, and "Share…" opening the share
 * dialog. A share or an unshare that lands reloads the template and the list; one the route
 * refuses keeps the dialog open with the route's text.
 */
import type { AgentTemplate, ShareAudience } from '@tai42/api-client';
import { Button, Card, ShareDialog, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { usePrincipals } from './agent-reads';
import { visibilityLabel } from './agent-visibility';
import { agentsListKey, agentTemplateKey } from './keys';

/** The agent kind's lead sentence of the share dialog's copy. */
export const AGENT_SHARE_LEAD =
  'People you share with can open their own sessions from this agent.';

type ShareWrite =
  { readonly act: 'share'; readonly audience: ShareAudience } | { readonly act: 'unshare' };

function AgentShareDialog({
  template,
  onClose,
}: {
  readonly template: AgentTemplate;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = usePrincipals();
  const write = useMutation({
    mutationFn: (request: ShareWrite) =>
      request.act === 'share'
        ? api.shareAgent(template.name, request.audience)
        : api.unshareAgent(template.name),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: agentTemplateKey(template.name) }),
        queryClient.invalidateQueries({ queryKey: agentsListKey }),
      ]);
      onClose();
    },
  });
  return (
    <ShareDialog
      name={template.name}
      sharedWith={template.shared_with}
      lead={AGENT_SHARE_LEAD}
      principals={principals}
      isPending={write.isPending}
      failure={write.error}
      onShare={(audience) => {
        write.mutate({ act: 'share', audience });
      }}
      onUnshare={() => {
        write.mutate({ act: 'unshare' });
      }}
      onClose={onClose}
    />
  );
}

export function AgentSharingRail({ template }: { readonly template: AgentTemplate }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="tai-stack">
        <h2 className="tai-card-title">Sharing</h2>
        <div className="tai-row">
          <span data-testid="agent-sharing">{visibilityLabel(template)}</span>
          <span aria-hidden="true">·</span>
          <Button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Share…
          </Button>
        </div>
      </div>
      {open ? (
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
