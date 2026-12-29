/**
 * A marketplace plugin's detail view, reached by drilling in on a `namespace/name`
 * ref: the listing info (readme, license, links, categories, tags), its contained
 * items, its version history, the advisories that currently apply, and the
 * install / update / uninstall actions. The detail query gates the listing's own
 * cards alone: an installed plugin keeps its version and its uninstall where the
 * listing cannot be read. The installed and advisory queries never blank the page —
 * their failures surface as loud inline strips in their own sections.
 */
import type { MarketplacePluginDetail } from '@tai42/api-client';
import {
  Card,
  CopyField,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  routeItemsOf,
  Skeleton,
  Stack,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { AdvisoriesStrip } from './advisories';
import { ActionsCard } from './plugin-detail-actions';
import {
  ActionResultCard,
  BackButton,
  InfoCard,
  ItemsCard,
  RoutesCard,
  VersionsCard,
} from './plugin-detail-cards';
import { PluginDetailDialogs } from './plugin-detail-dialogs';
import { RefusedActionLine } from './refused-action-line';
import type { ActionEnds } from './use-action-ends';
import { usePluginDetail } from './use-plugin-detail';

/** What stands in the listing's place while it is not read: its loading, or why it failed. */
function UnreadListing({
  detailQuery,
}: {
  readonly detailQuery: UseQueryResult<MarketplacePluginDetail>;
}): ReactNode {
  if (detailQuery.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(detailQuery.error)}
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }
  return (
    <>
      <Skeleton height={48} />
      <Skeleton height={120} />
      <Skeleton height={120} />
    </>
  );
}

export function PluginDetail({
  refValue,
  ends,
  onBack,
}: {
  readonly refValue: string;
  /** The page's ends of the actions started here, and what stands of them. */
  readonly ends: ActionEnds;
  readonly onBack: () => void;
}): ReactNode {
  const detail = usePluginDetail(refValue, ends);
  const { detailQuery, installedQuery, advisoriesQuery, actions } = detail;

  if (detail.slash < 0) {
    return (
      <Stack>
        <BackButton onBack={onBack} />
        <ErrorState
          message={`Malformed plugin reference "${refValue}" (expected "namespace/name").`}
        />
      </Stack>
    );
  }

  const plugin = detailQuery.data;
  // The route-carrying items of the latest version — a channel or router that
  // declares HTTP routes. When present, an update runs through the mount dialog.
  const routeItems = routeItemsOf(plugin?.latest?.items ?? []);
  // The stored `{item_name: base}` mounts of this plugin's installed row (absent until
  // the installed query lands, or when not installed): the routes card renders at the
  // ACTUAL base and the update dialog seeds from the CURRENT mount.
  const installedMounts = installedQuery.data?.installed.find(
    (row) => row.ref === refValue,
  )?.route_mounts;

  return (
    <Stack>
      <div className="tai-row">
        <BackButton onBack={onBack} />
        {plugin !== undefined ? (
          <h1 className="tai-page-title" style={{ wordBreak: 'break-word' }}>
            {refValue}
          </h1>
        ) : null}
      </div>

      <FailedRefreshBoundary noun={refValue} reads={[detailQuery, installedQuery, advisoriesQuery]}>
        {plugin !== undefined ? (
          <InfoCard detail={plugin} />
        ) : (
          <UnreadListing detailQuery={detailQuery} />
        )}

        <ActionsCard
          refValue={refValue}
          listingRead={plugin !== undefined}
          installedQuery={installedQuery}
          storeRefusalMessage={actions.storeRefusalMessage}
          onOpen={detail.openAction}
        />

        {/* A descriptor listing names no package, so there is nothing to copy. */}
        {plugin !== undefined && plugin.package !== null ? (
          <Card>
            <CopyField label="Package" value={plugin.package} idPrefix="install-package" />
          </Card>
        ) : null}

        {ends.result !== null ? <ActionResultCard result={ends.result} /> : null}
        <RefusedActionLine
          line={ends.refusalLine}
          storeOffSaid={actions.storeRefusalMessage !== null}
        />

        <AdvisoriesStrip
          isLoadingError={advisoriesQuery.isLoadingError}
          error={advisoriesQuery.error}
          onRetry={() => void advisoriesQuery.refetch()}
          advisories={advisoriesQuery.data?.advisories}
          refValue={refValue}
        />

        {plugin !== undefined ? (
          <>
            <ItemsCard detail={plugin} />
            <RoutesCard routeItems={routeItems} mounts={installedMounts} />
            <VersionsCard versions={plugin.versions} />
          </>
        ) : null}

        <PluginDetailDialogs
          dialogs={detail.dialogs}
          actions={actions}
          lineEnds={ends.lineEnds}
          refValue={refValue}
          name={detail.name}
          detail={plugin}
          routeItems={routeItems}
          // The server picks the highest version that fits this core: the listing's latest is
          // the one published last, which may be lower or not fit.
          version={null}
          installedMounts={installedMounts}
        />
      </FailedRefreshBoundary>
    </Stack>
  );
}
