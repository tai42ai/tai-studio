/**
 * The agent editor page (`?create=` for a new agent, `?agent=<name>` for one template): a
 * full page under its header, the form in the middle and, for a template that exists, the
 * rail with its *Versions* and *Sharing*, and the header's Delete. The page waits for the
 * reads the form opens on — the template, its history and the deployment's defaults — and
 * walls a failed one with Retry. A save, a rollback or a reload reopens the form on the
 * template as it now stands; a new agent's save opens its own page.
 */
import type { AgentDefaults, AgentTemplate } from '@tai42/api-client';
import {
  Button,
  Card,
  DirtyGuardBoundary,
  errorMessage,
  ErrorState,
  PageHeader,
  Skeleton,
  Stack,
  useAppNavigate,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { newAgentDraft, templateDraft } from './agent-draft';
import { useAgentDefaults, useAgentTemplate, useAgentVersions } from './agent-reads';
import { AgentEditorForm } from './AgentEditorForm';
import { AgentSharingRail } from './AgentSharingRail';
import { AgentVersionsRail } from './AgentVersionsRail';
import { DeleteAgentDialog } from './DeleteAgentDialog';
import { agentsListKey, agentTemplateKey, agentVersionsKey, myLimitsKey } from './keys';

export interface AgentEditorPageProps {
  /** The template's name, or `null` for a new agent. */
  readonly name: string | null;
}

function EditorLoading(): ReactNode {
  return (
    <Card>
      <div className="tai-stack" data-testid="agent-editor-loading">
        <Skeleton width="30%" height={18} />
        <Skeleton height={120} />
      </div>
    </Card>
  );
}

function NewAgentEditor({ defaults }: { readonly defaults: AgentDefaults }): ReactNode {
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  return (
    <AgentEditorForm
      initial={newAgentDraft(defaults)}
      isNew
      newestVersion={0}
      defaults={defaults}
      followsDefaultTools
      onSaved={(template) => {
        queryClient.setQueryData(agentTemplateKey(template.name), template);
        void queryClient.invalidateQueries({ queryKey: agentsListKey });
        void queryClient.invalidateQueries({ queryKey: myLimitsKey });
        navigate('agents', { agent: template.name }, { replace: true });
      }}
      onReload={() => {
        void queryClient.invalidateQueries({ queryKey: agentsListKey });
      }}
    />
  );
}

function ExistingAgentEditor({
  template,
  newestVersion,
  defaults,
}: {
  readonly template: AgentTemplate;
  readonly newestVersion: number;
  readonly defaults: AgentDefaults;
}): ReactNode {
  const queryClient = useQueryClient();
  // Each reopening of the form on the template as it now stands; never a background refetch.
  const [revision, setRevision] = useState(0);
  const reopen = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: agentTemplateKey(template.name) }),
      queryClient.invalidateQueries({ queryKey: agentVersionsKey(template.name) }),
      queryClient.invalidateQueries({ queryKey: agentsListKey }),
    ]);
    setRevision((current) => current + 1);
  };
  return (
    <AgentEditorForm
      key={revision}
      initial={templateDraft(template, defaults)}
      isNew={false}
      newestVersion={newestVersion}
      defaults={defaults}
      followsDefaultTools={template.tools === null}
      onSaved={() => void reopen()}
      onReload={() => void reopen()}
      rail={
        <>
          <AgentVersionsRail name={template.name} onRolledBack={() => void reopen()} />
          <AgentSharingRail template={template} />
        </>
      }
    />
  );
}

function ExistingAgentBody({
  name,
  defaults,
}: {
  readonly name: string;
  readonly defaults: AgentDefaults;
}): ReactNode {
  const template = useAgentTemplate(name);
  const versions = useAgentVersions(name);
  for (const read of [template, versions]) {
    if (read.isError) {
      return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
    }
  }
  if (template.data === undefined || versions.data === undefined) return <EditorLoading />;
  const newestVersion = Math.max(0, ...versions.data.map((version) => version.version));
  return (
    <ExistingAgentEditor
      template={template.data}
      newestVersion={newestVersion}
      defaults={defaults}
    />
  );
}

export function AgentEditorPage({ name }: AgentEditorPageProps): ReactNode {
  const defaults = useAgentDefaults();
  const [deleting, setDeleting] = useState(false);

  let body: ReactNode;
  if (defaults.isError) {
    body = (
      <ErrorState
        message={`The agent defaults could not be read: ${errorMessage(defaults.error)}`}
        onRetry={() => void defaults.refetch()}
      />
    );
  } else if (defaults.data === undefined) {
    body = <EditorLoading />;
  } else if (name === null) {
    body = <NewAgentEditor defaults={defaults.data} />;
  } else {
    body = <ExistingAgentBody name={name} defaults={defaults.data} />;
  }

  return (
    <DirtyGuardBoundary>
      <Stack gap={6}>
        <PageHeader
          eyebrow="Agents"
          title={name ?? 'New agent'}
          actions={
            name === null ? undefined : (
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setDeleting(true);
                }}
              >
                Delete
              </Button>
            )
          }
        />
        {body}
      </Stack>
      {deleting && name !== null ? (
        <DeleteAgentDialog
          name={name}
          onClose={() => {
            setDeleting(false);
          }}
        />
      ) : null}
    </DirtyGuardBoundary>
  );
}
