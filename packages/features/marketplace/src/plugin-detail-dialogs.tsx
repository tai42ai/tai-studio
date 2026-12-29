/** The plugin-detail action dialogs: the dispatcher that mounts the install / update /
 * uninstall dialog the detail holds open, and the confirms of a non-route update and an
 * uninstall. */
import type {
  MarketplaceInstallResult,
  MarketplacePluginDetail,
  MarketplaceUninstallResult,
} from '@tai42/api-client';
import {
  AppLink,
  ConfirmDialog,
  deliveryOf,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  MountInstallDialog,
  PluginInstallDialog,
  type RouteItem,
  useApi,
  useInstallAction,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { type UninstallEnds, type usePluginDetail, useUninstallEnds } from './use-plugin-detail';

type PluginDetailState = ReturnType<typeof usePluginDetail>;

/** The confirm for a NON-route update — a packaged/descriptor re-fetch and reload. */
function UpdatePluginDialog({
  refValue,
  detail,
  onUpdated,
  onFailed,
  onClose,
}: {
  readonly refValue: string;
  readonly detail: MarketplacePluginDetail;
  readonly onUpdated: (result: MarketplaceInstallResult) => void;
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const action = useInstallAction(refValue, 'Update');
  const failure = action.state.status === 'failed' ? action.state.error : null;
  const disabled = isFeatureDisabled(failure);
  return (
    <ConfirmDialog
      title="Update plugin"
      confirmLabel="Update"
      pendingLabel="Updating"
      confirmVariant="primary"
      isPending={action.state.status === 'pending'}
      failure={{ error: disabled ? null : failure, scope: 'update' }}
      disabledNote={
        disabled ? (
          <FeatureDisabled
            feature="Marketplace installs"
            message={featureDisabledMessage(failure)}
          />
        ) : undefined
      }
      onConfirm={() => {
        action.run({}).then(onUpdated, onFailed);
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Update {refValue} to the latest version?{' '}
        {/* A descriptor plugin installs nothing but its manifest entry; a
            packaged plugin is pip-installed. */}
        {deliveryOf(detail) === 'descriptor'
          ? 'The app will re-fetch the descriptor and reload.'
          : 'The app will pip-install the package and reload.'}
      </p>
      {/* An upgrade that adds a required variable is loudly refused by the server
          (no env dialog on update); name the recourse. */}
      <p className="tai-muted" style={{ margin: 0 }}>
        If the update needs a new required variable, set it in the{' '}
        <AppLink to="settings">environment editor</AppLink>, then retry.
      </p>
    </ConfirmDialog>
  );
}

/** The confirm's word of the connections the uninstall revokes: read, being read or not readable. */
function UninstallEndsLines({ ends }: { readonly ends: UninstallEnds }): ReactNode {
  const { lines, failed } = ends;
  if (failed !== null) {
    return (
      <ErrorState message={errorMessage(failed.error)} onRetry={() => void failed.refetch()} />
    );
  }
  if (lines === null) {
    return (
      <p role="status" className="tai-muted" style={{ margin: 0 }}>
        Reading the connections it ends…
      </p>
    );
  }
  return lines.map((line, index) => (
    <p key={index} style={{ margin: 0 }}>
      {line}
    </p>
  ));
}

/** The confirm of an uninstall, held until it says which connections the uninstall revokes. */
function UninstallPluginDialog({
  refValue,
  name,
  onUninstalled,
  onFailed,
  onClose,
}: {
  readonly refValue: string;
  /** The plugin's name without its namespace. */
  readonly name: string;
  readonly onUninstalled: (result: MarketplaceUninstallResult) => void;
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const ends = useUninstallEnds(name);
  const uninstall = useMutation({
    mutationFn: () => api.uninstallMarketplacePlugin({ ref: refValue }),
    onSuccess: onUninstalled,
    onError: onFailed,
  });
  return (
    <ConfirmDialog
      title="Uninstall plugin"
      confirmLabel="Uninstall"
      pendingLabel="Uninstalling"
      confirmDisabled={ends.lines === null}
      refreshNoun="the connections it ends"
      refreshReads={ends.reads}
      isPending={uninstall.isPending}
      failure={{ error: uninstall.error, scope: 'uninstall' }}
      onConfirm={() => {
        uninstall.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>Uninstall {refValue}? The app will remove the package and reload.</p>
      <UninstallEndsLines ends={ends} />
    </ConfirmDialog>
  );
}

/** Mount the dialog the detail holds open, or nothing while none is. */
export function PluginDetailDialogs({
  dialogs,
  actions,
  lineEnds,
  refValue,
  name,
  detail,
  routeItems,
  version,
  installedMounts,
}: {
  readonly dialogs: PluginDetailState['dialogs'];
  readonly actions: PluginDetailState['actions'];
  /** The page's line of an action refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
  readonly refValue: string;
  /** The plugin's name without its namespace. */
  readonly name: string;
  /** The listing, `undefined` while it is not read. */
  readonly detail: MarketplacePluginDetail | undefined;
  readonly routeItems: readonly RouteItem[];
  readonly version: string | null;
  readonly installedMounts?: Record<string, string>;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const onClose = (): void => {
    if (dialogs.close(dialog)) actions.resetFailure();
  };
  const refusedAfterClose = dialogs.failureOfDialogAct(dialog, lineEnds.failed);
  const onFailed = (error: unknown): void => {
    actions.onFailed(error);
    refusedAfterClose({ error, scope: dialog.kind, about: `${dialog.kind} ${refValue}` });
  };
  /** The end of a landed action: its own dialog closed, its receipt recorded. */
  const ended =
    <R,>(record: (receipt: R) => void) =>
    (receipt: R): void => {
      dialogs.close(dialog);
      record(receipt);
    };
  if (dialog.kind === 'uninstall') {
    return (
      <UninstallPluginDialog
        key={key}
        refValue={refValue}
        name={name}
        onUninstalled={ended(actions.onUninstalled)}
        onFailed={onFailed}
        onClose={onClose}
      />
    );
  }
  // Install and Update open from a listing that was read.
  if (detail === undefined) return null;
  if (dialog.kind === 'install') {
    return (
      <PluginInstallDialog
        key={key}
        refValue={refValue}
        version={version}
        detail={detail}
        onInstalled={ended(actions.onInstalled)}
        onFailed={onFailed}
        onDismiss={onClose}
      />
    );
  }
  if (routeItems.length > 0) {
    // Route-carrying plugins update through the mount dialog: the preview surfaces
    // any new collision or newly-public route to accept.
    return (
      <MountInstallDialog
        key={key}
        refValue={refValue}
        version={version}
        verb="Update"
        routeItems={routeItems}
        storedMounts={installedMounts}
        onDone={ended(actions.onUpdated)}
        onFailed={onFailed}
        onDismiss={onClose}
      />
    );
  }
  return (
    <UpdatePluginDialog
      key={key}
      refValue={refValue}
      detail={detail}
      onUpdated={ended(actions.onUpdated)}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
