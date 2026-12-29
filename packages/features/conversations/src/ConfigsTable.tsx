/**
 * The per-target conversation-config admin surface: every stored
 * `TargetConversationConfig` is a row — its target (kind + name), whether the target
 * opts into person linking (`multichannel`), and its first-contact greeting. A
 * "Create config" button opens the {@link ConfigFormDialog}; each row carries an Edit
 * door (the same dialog, prefilled) and a Delete door behind the house
 * `ConfirmDialog`.
 *
 * A config is inert operator presentation state (no key bound, no authority
 * delegated), so a delete is not authority-changing — but it IS a config the target
 * loses, so the confirm copy says so plainly.
 *
 * Every server-supplied value renders as escaped React text; no config field is ever
 * interpreted as markup.
 */
import { apiRoutes, type TargetConversationConfig } from '@tai42/api-client';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  OutsideAccessNote,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { ConfigFormDialog, type ConfigSaveFailure } from './ConfigFormDialog';
import { ConfigRow, configRowKey } from './ConfigRow';
import { conversationConfigsQuery } from './configs-query';
import { conversationConfigsKey } from './keys';
import { failedByKind, ReadFailure, useRegisterConversationRead } from './read-states';
import { failedOnPage, type WriteLineEnds } from './write-line';

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-4)',
};

/**
 * The confirm behind a row's Delete door, holding the delete write and its failure while it
 * is open; every refusal is told to `onFailed`, for the host's seat once it is gone.
 */
function DeleteConfigDialog({
  config,
  onClose,
  onFailed,
}: {
  readonly config: TargetConversationConfig;
  readonly onClose: () => void;
  readonly onFailed: (error: unknown) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: () => api.deleteConversationConfig(config.target_kind, config.target_name),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ queryKey: conversationConfigsKey });
    },
    onError: (error) => {
      onFailed(error);
    },
  });
  return (
    <ConfirmDialog
      title="Delete config"
      confirmLabel="Delete config"
      pendingLabel="Deleting"
      isPending={deleteMutation.isPending}
      failure={{
        error: deleteMutation.isError ? errorMessage(deleteMutation.error) : null,
        scope: 'delete config',
      }}
      onConfirm={() => {
        deleteMutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the config for <strong>{`${config.target_kind}: ${config.target_name}`}</strong>? New
        visitors to this target get no greeting, it no longer links a participant across channels,
        and any state binding it holds is removed. It cannot be undone.
      </p>
    </ConfirmDialog>
  );
}

/** The dialog the configs table holds open. */
type ConfigDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly config: TargetConversationConfig }
  | { readonly kind: 'delete'; readonly config: TargetConversationConfig };

type ConfigDialogs = ReturnType<typeof useOpenDialog<ConfigDialog>>;

/** The dialog the configs table holds open, and where a refusal of its write lands: in the
 *  dialog while it is open, on the page's line once it is gone. */
function OpenConfigDialog({
  dialogs,
  line,
}: {
  readonly dialogs: ConfigDialogs;
  readonly line: WriteLineEnds;
}): ReactNode {
  const { dialog } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  if (dialog.kind === 'delete') {
    const target = `${dialog.config.target_kind} ${dialog.config.target_name}`;
    return (
      <DeleteConfigDialog
        key={dialogs.key}
        config={dialog.config}
        onClose={close}
        onFailed={dialogs.failureOfDialogAct(
          dialog,
          failedOnPage(line, (error: unknown) => ({
            scope: 'delete config',
            about: `delete the config for ${target}`,
            error,
          })),
        )}
      />
    );
  }
  return (
    <ConfigFormDialog
      key={dialogs.key}
      {...(dialog.kind === 'edit' ? { initial: dialog.config } : {})}
      onClose={close}
      onFailed={dialogs.failureOfDialogAct(
        dialog,
        failedOnPage(line, ({ error, target }: ConfigSaveFailure) => ({
          scope: 'save config',
          about: `${dialog.kind === 'create' ? 'create' : 'save'} the config for ${target}`,
          error,
        })),
      )}
    />
  );
}

export function ConfigsTable({
  highlight,
  line,
}: {
  /** The config a deep link points at (`<target_kind>:<target_name>`), if any. */
  readonly highlight?: string;
  /** The page's write line: a write that ends after its dialog is gone says so there. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const configs = useQuery(conversationConfigsQuery(api));
  useRegisterConversationRead(configs);

  // Create and edit ride the one UPSERT door
  // (`PUT /api/conversation-configs/{target_kind}/{target_name}`); delete rides the
  // `DELETE` on the same path. Both gate on the template path with their method, which
  // the projection lists when the caller's grant admits it (projection ⊆ gate). The read
  // table below is unaffected; only the write controls gate.
  const canWrite = useCanWrite(
    apiRoutes.put_api_conversation_configs_target_kind_target_name.path,
    'PUT',
  );
  const canDelete = useCanWrite(
    apiRoutes.delete_api_conversation_configs_target_kind_target_name.path,
    'DELETE',
  );

  const dialogs = useOpenDialog<ConfigDialog>();
  const open = (next: ConfigDialog): void => {
    line.started();
    dialogs.open(next);
  };

  let body: ReactNode;
  if (configs.isPending) {
    body = <Skeleton height={160} />;
  } else if (configs.isLoadingError || failedByKind(configs)) {
    body = (
      <ReadFailure
        error={configs.error}
        onRetry={() => void configs.refetch()}
        forbiddenDescription="Reading the per-target conversation configs needs authority over them."
        notFoundDescription="Per-target conversation configs are not reachable on this deployment."
      />
    );
  } else if (configs.data.items.length === 0) {
    body = (
      <EmptyState
        title="No per-target configs"
        description={`A config sets a target's first-contact greeting, whether it links a participant across channels, and its state binding.${canWrite ? ' Create one for an agent or tool.' : ''}`}
      />
    );
  } else {
    body = (
      <ScrollRegion label="Conversation configs">
        <Table data-testid="conversation-configs-table">
          <THead>
            <TR>
              <TH>Target</TH>
              <TH>Multichannel</TH>
              <TH>Greeting</TH>
              <TH aria-label="Actions" />
            </TR>
          </THead>
          <TBody>
            {configs.data.items.map((config) => (
              <ConfigRow
                key={configRowKey(config)}
                config={config}
                canWrite={canWrite}
                canDelete={canDelete}
                highlighted={configRowKey(config) === highlight}
                onEdit={() => {
                  open({ kind: 'edit', config });
                }}
                onDelete={() => {
                  open({ kind: 'delete', config });
                }}
              />
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
    );
  }
  const highlightMissing =
    highlight !== undefined &&
    configs.data !== undefined &&
    !configs.data.items.some((config) => configRowKey(config) === highlight);

  return (
    <div data-testid="conversation-configs">
      <Card>
        <div style={headerStyle}>
          <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)' }}>Per-target configs</h2>
          {canWrite ? (
            <Button
              variant="primary"
              onClick={() => {
                open({ kind: 'create' });
              }}
            >
              Create config
            </Button>
          ) : null}
        </div>
        <div className="tai-stack tai-stack-3">
          {canWrite ? null : (
            <OutsideAccessNote>
              Creating a per-target config is outside your access.
            </OutsideAccessNote>
          )}
          {highlightMissing ? (
            <p role="status" style={{ margin: 0 }}>
              {`No config named '${highlight}'.`}
            </p>
          ) : null}
          {body}
        </div>
      </Card>
      <OpenConfigDialog dialogs={dialogs} line={line} />
    </div>
  );
}
