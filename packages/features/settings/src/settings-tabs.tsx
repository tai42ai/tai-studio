/**
 * The settings workbench's tab set: which core tabs a caller's projection makes
 * visible, and the assembled (core + plugin) `TabItem[]` the page renders. Kept out
 * of the page shell so the visibility gating and the ordering are testable and the
 * page component stays thin.
 */
import { type ApiPathPrefix, apiRoutes, type MeProjection } from '@tai42/api-client';
import {
  type CapabilityState,
  coversAnyRoute,
  ErrorBoundary,
  isFullProjection,
  type OwedEnd,
  type TabItem,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { contributionCovered, type usePluginContributions } from '@tai42/studio-sdk/host';
import type { ReactNode } from 'react';

import { ApiKeysTab } from './ApiKeysTab';
import { BackupTab } from './BackupTab';
import { EnvironmentTab } from './EnvironmentTab';
import { ProfilesTab } from './ProfilesTab';
import { RolesTab } from './RolesTab';
import { SandboxProfilesTab } from './SandboxProfilesTab';
import { ServicePrincipalsTab } from './ServicePrincipalsTab';
import { SettingsTab } from './SettingsTab';
import type { BackupImport } from './use-backup-import';

type PluginContributions = ReturnType<typeof usePluginContributions>;

/**
 * The read routes the Settings + Environment tabs load — the deployment's ADMIN-ONLY
 * `secret` config routes. A caller whose projection reaches only the sibling plain
 * `GET /api/config/mode` never sees either tab, so their admin-only reads never
 * 403-wall the surface.
 */
export const CONFIG_READ_ROUTES = [
  apiRoutes.get_api_config_settings_schema.path,
  apiRoutes.get_api_config_env.path,
] as const;
export const BACKUP_READ_ROUTE: ApiPathPrefix = '/api/backup';
/**
 * The Profiles tab reads only the `action=read` profiles LIST route — its OWN gate,
 * deliberately NOT folded into `CONFIG_READ_ROUTES`, so a scoped editor who can list
 * profiles but not read env/settings-schema sees the Profiles tab alone.
 */
export const PROFILES_READ_ROUTES = [apiRoutes.get_api_config_profiles.path] as const;
/** The Roles tab reads `GET /api/auth/roles` — an admin-only `secret` route. */
export const ROLES_READ_ROUTE = apiRoutes.get_api_auth_roles.path;
/** The Sandbox profiles tab reads `GET /api/sandbox/profiles`, the profiles in the caller's reach. */
export const SANDBOX_PROFILES_READ_ROUTE = apiRoutes.get_api_sandbox_profiles.path;
/** The Service principals tab reads `GET /api/auth/principals` — an administrator's read. */
export const PRINCIPALS_READ_ROUTE = apiRoutes.get_api_auth_principals.path;

/**
 * Whether a core tab whose reads live under `prefixes` is visible to this caller. A
 * full (admin / gate-off) projection shows every tab; a scoped session shows the tab
 * only when its projection reaches one of the tab's read routes. Fails closed while
 * the projection is not ready.
 */
export function coreTabVisible(state: CapabilityState, prefixes: readonly string[]): boolean {
  if (state.status !== 'ready') return false;
  return isFullProjection(state.projection) || coversAnyRoute(state.projection, prefixes);
}

/**
 * The ordered tab set: the visible core tabs (Settings/Environment gated together on the config
 * reads, Profiles on its own gate, API keys always, Sandbox profiles, Service principals, Backup
 * and Roles on their reads), then any plugin settings tabs — filtered by their capability
 * requirement, sorted by (pluginId, title), each wrapped in an {@link ErrorBoundary} and carrying
 * a collision-proof `plugin:{pluginId}:{id}` value. The effective read-only flows to the tabs
 * whose writes a read-only config refuses; the others gate theirs on the caller's own access. What
 * a write must still say once its tab is gone is the page's: its line and its owed text; so is the
 * backup import, whose dialog is the page's too; a plugin tab's contract is `{ pluginId }`.
 */
export function buildSettingsTabs(input: {
  readonly readOnly: boolean;
  readonly configVisible: boolean;
  readonly profilesVisible: boolean;
  readonly backupVisible: boolean;
  readonly rolesVisible: boolean;
  readonly sandboxProfilesVisible: boolean;
  readonly principalsVisible: boolean;
  readonly pluginStatus: PluginContributions['status'];
  readonly contributions: PluginContributions['contributions'];
  readonly projection: MeProjection;
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of an act that landed with its completion owed. */
  readonly onOwed: OwedEnd;
  readonly backupImport: BackupImport;
}): TabItem[] {
  const { readOnly, lineEnds } = input;
  const tabs: TabItem[] = [];
  if (input.configVisible) {
    tabs.push(
      {
        value: 'settings',
        label: 'Settings',
        content: <SettingsTab readOnly={readOnly} lineEnds={lineEnds} />,
      },
      {
        value: 'environment',
        label: 'Environment',
        content: <EnvironmentTab readOnly={readOnly} lineEnds={lineEnds} />,
      },
    );
  }
  if (input.profilesVisible) {
    tabs.push({
      value: 'profiles',
      label: 'Profiles',
      content: <ProfilesTab readOnly={readOnly} lineEnds={lineEnds} />,
    });
  }
  tabs.push({
    value: 'api-keys',
    label: 'API keys',
    content: (
      <ApiKeysTab
        publicId={input.projection.public_resource_id}
        lineEnds={lineEnds}
        onOwed={input.onOwed}
      />
    ),
  });
  if (input.sandboxProfilesVisible) {
    tabs.push({
      value: 'sandbox-profiles',
      label: 'Sandbox profiles',
      content: <SandboxProfilesTab lineEnds={lineEnds} />,
    });
  }
  if (input.principalsVisible) {
    tabs.push({
      value: 'service-principals',
      label: 'Service principals',
      content: <ServicePrincipalsTab lineEnds={lineEnds} onOwed={input.onOwed} />,
    });
  }
  if (input.backupVisible) {
    tabs.push({
      value: 'backup',
      label: 'Backup',
      content: <BackupTab readOnly={readOnly} backupImport={input.backupImport} />,
    });
  }
  if (input.rolesVisible) {
    tabs.push({
      value: 'roles',
      label: 'Roles',
      content: <RolesTab readOnly={readOnly} lineEnds={lineEnds} />,
    });
  }

  // Plugin tabs appear only once the load pass has committed them; until then the tab
  // bar is exactly the core tabs (no churn). The projection is `ready` at the call site.
  if (input.pluginStatus === 'ready') {
    const pluginTabs = [...input.contributions.settingsTabs]
      .filter((registered) =>
        contributionCovered(input.projection, registered.requiredCapabilities),
      )
      .sort((a, b) => a.pluginId.localeCompare(b.pluginId) || a.title.localeCompare(b.title))
      .map((registered): TabItem => {
        const TabComponent = registered.component;
        const content: ReactNode = (
          <ErrorBoundary label={registered.pluginId}>
            <TabComponent pluginId={registered.pluginId} />
          </ErrorBoundary>
        );
        return {
          value: `plugin:${registered.pluginId}:${registered.id}`,
          label: registered.title,
          content,
        };
      });
    tabs.push(...pluginTabs);
  }
  return tabs;
}
