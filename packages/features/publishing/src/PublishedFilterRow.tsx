/**
 * The published list's filters: the kind, each by its label, and a search by name. Where the
 * deployment's page kinds could not be read, the Kind filter says so under itself, with Retry.
 */
import type { PublishingFacts } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  Field,
  publicationKindChoices,
  Select,
  TextInput,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { PUBLISHED_SEARCH_LABEL, type PublishedFilter } from './use-published-filter';

/** The Kind value that stands for no filter: no kind has this name. */
const ANY_KIND = '*';

export function PublishedFilterRow({
  filter: { containerRef, kind, setKind, query, setQuery, isFiltered, clear },
  publishing,
}: {
  readonly filter: PublishedFilter;
  readonly publishing: UseQueryResult<PublishingFacts>;
}): ReactNode {
  return (
    <div
      ref={containerRef}
      className="tai-row"
      role="group"
      aria-label="Filter publications"
      style={{ alignItems: 'flex-end' }}
    >
      <Field
        label="Kind"
        description={publishing.isLoadingError ? errorMessage(publishing.error) : undefined}
      >
        <Select
          value={kind ?? ANY_KIND}
          onValueChange={(next) => {
            setKind(next === ANY_KIND ? undefined : next);
          }}
          options={[
            { value: ANY_KIND, label: 'All kinds' },
            ...publicationKindChoices(publishing.data?.kinds ?? []),
          ]}
        />
      </Field>
      {publishing.isLoadingError ? (
        <Button type="button" onClick={() => void publishing.refetch()}>
          Retry
        </Button>
      ) : null}
      <TextInput
        type="search"
        aria-label={PUBLISHED_SEARCH_LABEL}
        placeholder="Search by name"
        value={query}
        style={{ flex: '1 1 16rem' }}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      {isFiltered ? (
        <Button type="button" variant="ghost" onClick={clear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
