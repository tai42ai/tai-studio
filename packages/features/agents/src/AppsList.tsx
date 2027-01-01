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
  SkeletonRows,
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
  const { containerRef, query, setQuery, matches, clear } = useAppsFilter(search);
  const shown = apps.filter(matches);
  return (
    <Stack>
      <div ref={containerRef} className="tai-row">
        <TextInput
          type="search"
          aria-label={APPS_SEARCH_LABEL}
          placeholder="Search by name"
          value={query}
          style={{ flex: '1 1 16rem' }}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </div>
      <Card>
        {shown.length === 0 ? (
          <EmptyState
            title="No apps match these filters."
            action={
              <Button type="button" onClick={clear}>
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
    return <SkeletonRows height={40} data-testid="apps-loading" />;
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
