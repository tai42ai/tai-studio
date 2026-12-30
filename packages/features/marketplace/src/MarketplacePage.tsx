/**
 * The marketplace shell page. It owns the tab (browse / installed) and the
 * drill-in `plugin` search param: when a plugin is selected the detail view
 * replaces the browse chrome. It holds what outlives a tab or a plugin's view: the
 * upgrade-all run, and how an action ended: its receipt, or the line of one refused once
 * its dialog was gone. Browse is a text search + facet chips (kind, category, tags) + a sort
 * control over a server-paged ("Load more") set of listings, shown as a card grid or a table by
 * the shared list/card switch, whose choice persists per tab. Every filter lives in the URL; the
 * page number does not (the infinite query owns it).
 */
import {
  Button,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  PageHeader,
  type PageProps,
  Skeleton,
  Stack,
  Tabs,
  useApi,
  useAppNavigate,
  useRegisterRefreshableRead,
  useViewMode,
  ViewToggle,
} from '@tai42/studio-sdk';
import { useInfiniteQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';

import { activeTab, type MarketplaceSearch, mergeSearch, searchParams } from './filters';
import { InstalledTab } from './InstalledTab';
import { marketplaceSearchKey } from './keys';
import { BROWSE_VIEW_SURFACE, ListingResults } from './listing-views';
import {
  CategoryFacet,
  FacetChip,
  KindFacet,
  SearchBar,
  SortFacet,
  vocabularyWith,
} from './marketplace-facets';
import { ActionResultCard } from './plugin-detail-cards';
import { PluginDetail } from './PluginDetail';
import { RefusedActionLine } from './refused-action-line';
import { useActionEnds } from './use-action-ends';
import { useUpgradeAll } from './use-upgrade-all';

function BrowseSection({ search }: { readonly search: MarketplaceSearch }): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const params = searchParams(search);
  const query = useInfiniteQuery({
    queryKey: marketplaceSearchKey(params),
    queryFn: ({ pageParam, signal }) =>
      api.searchMarketplace({ ...params, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.page_size < last.total ? last.page + 1 : undefined,
  });
  useRegisterRefreshableRead(query);

  const [viewMode, setViewMode] = useViewMode(BROWSE_VIEW_SURFACE, 'cards');

  // The loaded pages flattened once per fetch, not on every render: a long
  // "Load more" session re-renders on each facet hover and view switch.
  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.listings) ?? [],
    [query.data],
  );
  const selectedTags = search.tags ?? [];

  const tagVocab = useMemo(
    () =>
      vocabularyWith(
        rows.flatMap((row) => row.tags),
        search.tags ?? [],
      ),
    [rows, search.tags],
  );
  const selectedTagSet = new Set(selectedTags);

  const toggleTag = (tag: string): void => {
    const next = selectedTagSet.has(tag)
      ? selectedTags.filter((value) => value !== tag)
      : [...selectedTags, tag];
    navigate('marketplace', mergeSearch(search, { tags: next.length > 0 ? next : undefined }));
  };

  return (
    <Stack>
      <SearchBar search={search} />

      <div className="tai-row">
        <SortFacet search={search} />
        <CategoryFacet search={search} />
        <div style={{ marginLeft: 'auto' }}>
          <ViewToggle value={viewMode} onValueChange={setViewMode} aria-label="Plugins view" />
        </div>
      </div>

      <KindFacet search={search} />

      {tagVocab.length > 0 ? (
        <div role="group" aria-label="Filter by tag" className="tai-row">
          {tagVocab.map((tag) => (
            <FacetChip
              key={tag}
              label={tag}
              active={selectedTagSet.has(tag)}
              onToggle={() => {
                toggleTag(tag);
              }}
            />
          ))}
        </div>
      ) : null}

      {query.isPending ? (
        <div className="tai-stack tai-stack-2">
          <Skeleton height={32} />
          <Skeleton height={32} />
          <Skeleton height={32} />
        </div>
      ) : query.isLoadingError ? (
        // Only the initial-load failure (no pages loaded) blanks the list. Once
        // pages are loaded, the retained results stay: a failed re-read is the
        // page's line, a failed Load-more sits by the Load-more control.
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <div className="tai-stack tai-stack-3">
          {rows.length === 0 ? (
            <EmptyState
              title="No plugins match"
              description="No plugins match the current filters."
            />
          ) : (
            <>
              <ListingResults rows={rows} search={search} mode={viewMode} />
              {query.isFetchNextPageError ? (
                <div
                  role="alert"
                  className="tai-stack tai-stack-2"
                  style={{ alignItems: 'center' }}
                >
                  <span className="tai-status tai-status-err">
                    Could not load more: {errorMessage(query.error)}
                  </span>
                  <Button
                    onClick={() => void query.fetchNextPage()}
                    disabled={query.isFetchingNextPage}
                  >
                    {query.isFetchingNextPage ? 'Loading…' : 'Retry load more'}
                  </Button>
                </div>
              ) : query.hasNextPage ? (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <Button
                    onClick={() => void query.fetchNextPage()}
                    disabled={query.isFetchingNextPage}
                  >
                    {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </Stack>
  );
}

export function MarketplacePage({ search }: PageProps<'marketplace'>): ReactNode {
  const navigate = useAppNavigate();
  const upgradeAll = useUpgradeAll();
  const ends = useActionEnds(search.plugin ?? null);

  if (search.plugin !== undefined) {
    // One plugin's page is one view: nothing of it, an open confirm among them, carries to
    // another's.
    return (
      <PluginDetail
        key={search.plugin}
        refValue={search.plugin}
        ends={ends}
        onBack={() => {
          navigate('marketplace', mergeSearch(search, { plugin: undefined }));
        }}
      />
    );
  }

  const tab = activeTab(search);

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Administration" title="Marketplace" />
      {ends.result !== null ? <ActionResultCard result={ends.result} /> : null}
      <RefusedActionLine line={ends.refusalLine} />

      <FailedRefreshBoundary noun="marketplace">
        <Tabs
          value={tab}
          onValueChange={(next) => {
            navigate(
              'marketplace',
              mergeSearch(search, { tab: next === 'browse' ? undefined : (next as 'installed') }),
            );
          }}
          items={[
            { value: 'browse', label: 'Browse', content: <BrowseSection search={search} /> },
            {
              value: 'installed',
              label: 'Installed',
              content: <InstalledTab search={search} upgradeAll={upgradeAll} />,
            },
          ]}
        />
      </FailedRefreshBoundary>
    </Stack>
  );
}
