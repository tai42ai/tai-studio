/**
 * The agent editor page (`?create=` for a new agent, `?agent=<name>` for one template): a
 * full page under its header, the form in the middle and, for a template that exists, the
 * rail with its *Versions* and *Sharing*. The owner's acts — Save, Roll back, Share… and the
 * header's Delete — are offered to the template's owner once it is read; any other session
 * reads the template only. The page waits for the reads the form opens on — the template,
 * its history and the deployment's defaults — and walls a failed opening read with Retry. A
 * re-read of them, asked for or not, that lands refreshes the rail, the sharing, the next
 * version number and an unchanged draft; a changed draft holds through it. One that fails is
 * said above the editor with Retry, the form kept on its last copy. A save re-reads the
 * template and its history before it reads as landed; a rollback or a reload drops the draft
 * and reopens the form on the copy read, waiting for it as for an opening read, with focus
 * on Save. A new agent's save opens its own page, and a delete that lands closes the form and
 * returns to the explorer.
 */
import type { AgentDefaults } from '@tai42/api-client';
import {
  Button,
  Card,
  DirtyGuardBoundary,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  ownsRecord,
  PageHeader,
  Skeleton,
  Stack,
  useAppNavigate,
  useCapabilities,
  useRegisterRefreshableRead,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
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
      onSaved={(template) => {
        void queryClient.invalidateQueries({ queryKey: agentsListKey });
        void queryClient.invalidateQueries({ queryKey: myLimitsKey });
        navigate('agents', { agent: template.name }, { replace: true });
      }}
    />
  );
}

function ExistingAgentEditor({
  name,
  isOwner,
  defaults,
  shareEnds,
}: {
  readonly name: string;
  readonly isOwner: boolean;
  readonly defaults: AgentDefaults;
  readonly shareEnds: WriteLineEnds;
}): ReactNode {
  const queryClient = useQueryClient();
  const template = useAgentTemplate(name);
  const versions = useAgentVersions(name);
  useRegisterRefreshableRead(template);
  useRegisterRefreshableRead(versions);
  // Each reopening of the form after the person dropped the draft: a rollback, Reload.
  const [revision, setRevision] = useState(0);
  const [reopening, setReopening] = useState(false);
  // The re-read the page asks for after a write or a reload, settled before its caller goes
  // on; a failed one is the boundary's to say.
  const reread = async (): Promise<void> => {
    void queryClient.invalidateQueries({ queryKey: agentsListKey });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: agentTemplateKey(name) }),
      queryClient.invalidateQueries({ queryKey: agentVersionsKey(name) }),
    ]);
  };
  const reopen = async (): Promise<void> => {
    setReopening(true);
    await reread();
    setReopening(false);
    setRevision((current) => current + 1);
  };
  for (const read of [template, versions]) {
    if (read.isLoadingError) {
      return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
    }
  }
  if (template.data === undefined || versions.data === undefined || reopening) {
    return <EditorLoading />;
  }
  // After a save the template is ahead of a history not read again yet; after a rollback the
  // history holds versions newer than the active one.
  const newestVersion = Math.max(
    template.data.version,
    ...versions.data.map((version) => version.version),
  );
  return (
    <AgentEditorForm
      key={revision}
      initial={templateDraft(template.data, defaults)}
      isNew={false}
      readOnly={!isOwner}
      newestVersion={newestVersion}
      reopened={revision > 0}
      onSaved={reread}
      onReload={() => void reopen()}
      rail={
        <>
          <AgentVersionsRail
            name={name}
            versions={versions.data}
            canRollBack={isOwner}
            onRolledBack={() => void reopen()}
          />
          <AgentSharingRail template={template.data} canShare={isOwner} ends={shareEnds} />
        </>
      }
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
  // A share the server refused once its dialog is gone stands under the header on this agent.
  const { ends: shareEnds, line: shareLine } = useWriteLine(name);

  let body: ReactNode;
  if (deleted) {
    body = null;
  } else if (defaults.isLoadingError) {
    body = (
      <ErrorState
        message={`The agent defaults could not be loaded: ${errorMessage(defaults.error)}`}
        onRetry={() => void defaults.refetch()}
      />
    );
  } else if (defaults.data === undefined) {
    body = <EditorLoading />;
  } else if (name === null) {
    body = <NewAgentEditor defaults={defaults.data} />;
  } else {
    body = (
      <ExistingAgentEditor
        name={name}
        isOwner={isOwner}
        defaults={defaults.data}
        shareEnds={shareEnds}
      />
    );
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
        {shareLine === null ? null : <WriteFailure {...shareLine} />}
        <FailedRefreshBoundary noun={name ?? 'the agent defaults'} reads={[defaults]}>
          {body}
        </FailedRefreshBoundary>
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
