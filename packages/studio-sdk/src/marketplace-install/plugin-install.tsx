/**
 * The install of one marketplace plugin from its listing, in place (`PluginInstallPanel`) or
 * in a dialog (`PluginInstallDialog`).
 */
import type { MarketplaceInstallResult, MarketplacePluginDetail } from '@tai42/api-client';
import type { ReactNode } from 'react';

import {
  MountInstallDialog,
  type MountInstallDialogProps,
  MountInstallForm,
} from './mount-install';
import { requiredEnvHints } from './plugin-detail';
import { routeItemsOf } from './route-items';

export interface PluginInstallProps {
  readonly refValue: string;
  /** The version to install; `null` lets the server pick. */
  readonly version: string | null;
  readonly detail: MarketplacePluginDetail;
  /** After a 2xx install; the host invalidates its own caches and renders the report. */
  readonly onInstalled: (result: MarketplaceInstallResult) => void;
  /** After a failed install, already rendered in place; the host may record a store-off refusal. */
  readonly onFailed?: (error: unknown) => void;
  /** The user closed or cancelled without installing. */
  readonly onDismiss: () => void;
}

/** The install window's props for a listing. */
function windowProps({
  detail,
  onInstalled,
  ...props
}: PluginInstallProps): MountInstallDialogProps {
  return {
    ...props,
    verb: 'Install',
    routeItems: routeItemsOf(detail.latest?.items ?? []),
    envHints: requiredEnvHints(detail),
    listedVersion: detail.latest?.version,
    onDone: onInstalled,
  };
}

/** The install in place, with its own Install button. */
export function PluginInstallPanel(props: PluginInstallProps): ReactNode {
  return <MountInstallForm {...windowProps(props)} />;
}

/** The install in a dialog titled "Install plugin". */
export function PluginInstallDialog(props: PluginInstallProps): ReactNode {
  return <MountInstallDialog {...windowProps(props)} />;
}

/** The line that stands in for an Install control this session's grant does not admit. */
export const INSTALL_NO_GRANT =
  'This session cannot install from the marketplace. Installing needs administrator access to POST /api/marketplace/install; ask an administrator to install it.';
