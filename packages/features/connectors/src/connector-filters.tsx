/** The filters of the connectors' list: a text, whether one is connected or custom, and its category. */
import type { ConnectionView, ConnectorCategoryView, ListedConnector } from '@tai42/api-client';
import { ChipGroup, Field, SearchableSelect, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { isConnected } from './services';

const SHOWN = [
  { value: 'all', label: 'All' },
  { value: 'connected', label: 'Connected' },
  { value: 'custom', label: 'Custom' },
  { value: 'not-connected', label: 'Not connected' },
] as const;

type Shown = (typeof SHOWN)[number]['value'];

/** The category value that stands for no filter: no category has an empty id. */
const ALL_CATEGORIES = '';

export interface ConnectorFilter {
  readonly text: string;
  readonly shown: Shown;
  readonly category: string;
}

export const NO_FILTER: ConnectorFilter = { text: '', shown: 'all', category: ALL_CATEGORIES };

/** Whether `connector` is among those `shown`; neither connected nor not while `connections` are not read. */
function isShown(
  shown: Shown,
  connector: ListedConnector,
  connections: readonly ConnectionView[] | null,
): boolean {
  switch (shown) {
    case 'all':
      return true;
    case 'custom':
      return connector.source.kind === 'custom';
    case 'connected':
      return connections !== null && isConnected(connector, connections);
    case 'not-connected':
      return connections !== null && !isConnected(connector, connections);
  }
}

export function filteredConnectors(
  connectors: readonly ListedConnector[],
  connections: readonly ConnectionView[] | null,
  { text, shown, category }: ConnectorFilter,
): ListedConnector[] {
  const sought = text.trim().toLowerCase();
  return connectors.filter(
    (connector) =>
      (category === ALL_CATEGORIES || connector.category === category) &&
      isShown(shown, connector, connections) &&
      [connector.display_name, connector.name, connector.description].some((said) =>
        said.toLowerCase().includes(sought),
      ),
  );
}

export function ConnectorFilters({
  filter,
  categories,
  onChange,
}: {
  readonly filter: ConnectorFilter;
  readonly categories: readonly ConnectorCategoryView[];
  readonly onChange: (filter: ConnectorFilter) => void;
}): ReactNode {
  return (
    <div
      className="tai-row"
      role="group"
      aria-label="Filter connectors"
      style={{ alignItems: 'flex-end' }}
    >
      <Field label="Search" style={{ flex: '1 1 16rem' }}>
        <TextInput
          type="search"
          value={filter.text}
          placeholder="Search connectors"
          onChange={(event) => {
            onChange({ ...filter, text: event.target.value });
          }}
        />
      </Field>
      <Field label="Show" group>
        <ChipGroup
          mode="single"
          options={SHOWN}
          value={filter.shown}
          onValueChange={(next) => {
            onChange({
              ...filter,
              shown: SHOWN.find(({ value }) => value === next)?.value ?? 'all',
            });
          }}
        />
      </Field>
      <Field label="Category">
        <SearchableSelect
          value={filter.category}
          searchLabel="Search categories"
          onValueChange={(category) => {
            onChange({ ...filter, category });
          }}
          options={[
            { value: ALL_CATEGORIES, label: 'All categories' },
            ...categories.map(({ id, display_name: label }) => ({ value: id, label })),
          ]}
        />
      </Field>
    </div>
  );
}
