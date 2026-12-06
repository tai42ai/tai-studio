/**
 * The agent editor page (`?create=` for a new agent, `?agent=<name>` for one template): a
 * full page under its header, the form in the middle and, for a template that exists, the
 * rail with its *Versions* and *Sharing*. The owner's acts — Save, Roll back, Share… and the
 * header's Delete — are offered to the template's owner once it is read; any other session
 * reads the template only. The page waits for the reads the form opens on — the template,
 * its history and the deployment's defaults — and walls a failed one with Retry. A save, a
 * rollback or a reload re-reads the template and reopens the form on it as it now stands,
 * walling a failed re-read with Retry; a re-read the page did not ask for changes nothing on
 * screen. A new agent's save opens its own page, and a delete that lands closes the form
 * and returns to the explorer.
 */
import type { AgentDefaults, AgentTemplate, AgentTemplateVersion } from '@tai42/api-client';
import {
  Button,
  Card,
  DirtyGuardBoundary,
  errorMessage,
  ErrorState,
  ownsRecord,
  PageHeader,
  Skeleton,
  Stack,
  useAppNavigate,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';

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
      readOnly={false}
      newestVersion={0}
      defaults={defaults}
      followsDefaultTools
      onSaved={(template) => {
        queryClient.setQueryData(agentTemplateKey(template.name), template);
        void queryClient.invalidateQueries({ queryKey: agentsListKey });
        void queryClient.invalidateQueries({ queryKey: myLimitsKey });
        navigate('agents', { agent: template.name }, { replace: true });
      }}
    />
  );
}

function ExistingAgentEditor({
  template,
  versions,
  isOwner,
  newestVersion,
  defaults,
}: {
  readonly template: AgentTemplate;
  readonly versions: readonly AgentTemplateVersion[];
  readonly isOwner: boolean;
  readonly newestVersion: number;
  readonly defaults: AgentDefaults;
}): ReactNode {
  const queryClient = useQueryClient();
  // Each reopening of the form on the template as it now stands; never a background refetch.
  const [revision, setRevision] = useState(0);
  const [reopenFailure, setReopenFailure] = useState<unknown>(null);
  const reopen = async (): Promise<void> => {
    void queryClient.invalidateQueries({ queryKey: agentsListKey });
    try {
      await Promise.all([
        queryClient.invalidateQueries(
          { queryKey: agentTemplateKey(template.name) },
          { throwOnError: true },
        ),
        queryClient.invalidateQueries(
          { queryKey: agentVersionsKey(template.name) },
          { throwOnError: true },
        ),
      ]);
    } catch (error: unknown) {
      setReopenFailure(error);
      return;
    }
    setReopenFailure(null);
    setRevision((current) => current + 1);
  };
  if (reopenFailure !== null) {
    return <ErrorState message={errorMessage(reopenFailure)} onRetry={() => void reopen()} />;
  }
  return (
    <AgentEditorForm
      key={revision}
      initial={templateDraft(template, defaults)}
      isNew={false}
      readOnly={!isOwner}
      newestVersion={newestVersion}
      defaults={defaults}
      followsDefaultTools={template.tools === null}
      onSaved={() => void reopen()}
      onReload={() => void reopen()}
      rail={
        <>
          <AgentVersionsRail
            name={template.name}
            versions={versions}
            canRollBack={isOwner}
            onRolledBack={() => void reopen()}
          />
          <AgentSharingRail template={template} canShare={isOwner} />
        </>
      }
    />
  );
}

function ExistingAgentBody({
  name,
  isOwner,
  defaults,
}: {
  readonly name: string;
  readonly isOwner: boolean;
  readonly defaults: AgentDefaults;
}): ReactNode {
  const template = useAgentTemplate(name);
  const versions = useAgentVersions(name);
  for (const read of [template, versions]) {
    if (read.isLoadingError) {
      return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
    }
  }
  if (template.data === undefined || versions.data === undefined) return <EditorLoading />;
  const newestVersion = Math.max(0, ...versions.data.map((version) => version.version));
  return (
    <ExistingAgentEditor
      template={template.data}
      versions={versions.data}
      isOwner={isOwner}
      newestVersion={newestVersion}
      defaults={defaults}
    />
  );
}

export function AgentEditorPage({ name }: AgentEditorPageProps): ReactNode {
  const navigate = useAppNavigate();
  const defaults = useAgentDefaults();
  const template = useAgentTemplate(name);
  const { state } = useCapabilities();
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const isOwner = template.data !== undefined && ownsRecord(state, template.data.owner);

  let body: ReactNode;
  if (deleted) {
    body = null;
  } else if (defaults.isLoadingError) {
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
    body = <ExistingAgentBody name={name} isOwner={isOwner} defaults={defaults.data} />;
  }

  return (
    <DirtyGuardBoundary>
      <Stack gap={6}>
        <PageHeader
          eyebrow="Agents"
          title={name ?? 'New agent'}
          actions={
            isOwner && !deleted ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setDeleting(true);
                }}
              >
                Delete
              </Button>
            ) : undefined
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
          onDeleted={() => {
            // Close the dialog and the form, its dirty registration with it, before the move.
            flushSync(() => {
              setDeleting(false);
              setDeleted(true);
            });
            navigate('agents', {}, { replace: true });
          }}
        />
      ) : null}
    </DirtyGuardBoundary>
  );
}
