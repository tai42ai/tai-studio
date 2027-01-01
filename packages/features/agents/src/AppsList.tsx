/**
 * The apps in the caller's reach under their search by name. While publishing is off its note
 * stands in their place.
 */
import type { PublicationEntry } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  Skeleton,
  Stack,
  TextInput,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { AppsRead } from './app-reads';
import { AppsTable, type AppsTableProps } from './AppsTable';
import { APPS_SEARCH_LABEL, useAppsFilter } from './useAppsFilter';

type RowProps = Pick<AppsTableProps, 'search' | 'onDelete'>;

function SearchedApps({
  apps,
  search,
  onDelete,
}: RowProps & { readonly apps: readonly PublicationEntry[] }): ReactNode {
  const filter = useAppsFilter(search);
  const shown = apps.filter(filter.matches);
  return (
    <Stack>
      <div ref={filter.containerRef} className="tai-row">
        <TextInput
          type="search"
          aria-label={APPS_SEARCH_LABEL}
          placeholder="Search by name"
          value={filter.query}
          style={{ flex: '1 1 16rem' }}
          onChange={(event) => {
            filter.setQuery(event.target.value);
          }}
        />
      </div>
      <Card>
        {shown.length === 0 ? (
          <EmptyState
            title="No apps match these filters."
            action={
              <Button type="button" onClick={filter.clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <AppsTable apps={shown} search={search} onDelete={onDelete} />
        )}
      </Card>
    </Stack>
  );
}

export function AppsList({
  apps: { list, off },
  ...row
}: RowProps & { readonly apps: AppsRead }): ReactNode {
  if (off) {
    return <FeatureDisabled feature="Publishing" message={featureDisabledMessage(list.error)} />;
  }
  if (list.isPending) {
    return (
      <div className="tai-stack tai-stack-2" data-testid="apps-loading">
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  if (list.isLoadingError) {
    return <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  }
  if (list.data.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No apps yet."
          description="Publish a folder of a session as an app, or create one here and publish into it later."
        />
      </Card>
    );
  }
  return <SearchedApps apps={list.data} {...row} />;
}
