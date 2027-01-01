/** The card of the places that convert files: which there are, what each converts, and its Edit. */
import type { ConversionPlace, MediaFormat } from '@tai42/api-client';
import {
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  Field,
  heldDialog,
  matchesSearch,
  type OwedEnd,
  SkeletonRows,
  TextInput,
  useApi,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { LinesDialog } from './LinesDialog';
import { sortedPlaces } from './place-kinds';
import { PlacesTable } from './PlacesTable';
import { conversionPlacesQuery, conversionsQuery, mediaFormatsQuery } from './reads';

const TITLE = 'Where files are converted';
const DESCRIPTION =
  'Routes, agent templates and presets can convert the files they get. Each converts only the formats set for it here.';
const NOTE =
  'Schedules and hooks are not listed: the agent template or the preset they run converts their files. To convert files for a tool, make a preset of that tool. In its Input schema mark which input is a file, and in its Input map hand the result to the tool. The preset then appears here.';
const EMPTY =
  'Nothing here yet. The routes, agent templates and presets you can see appear here once they can take a file.';

function ListedPlaces({
  places,
  formats,
  onEdit,
}: {
  readonly places: readonly ConversionPlace[];
  readonly formats: readonly MediaFormat[];
  readonly onEdit: (place: ConversionPlace) => void;
}): ReactNode {
  const [search, setSearch] = useState('');
  if (places.length === 0) return <EmptyState title={EMPTY} />;
  const shown = sortedPlaces(places).filter(({ name }) => matchesSearch(search, name));
  return (
    <>
      <Field label="Filter by name">
        <TextInput
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      </Field>
      {shown.length === 0 ? (
        <EmptyState
          title="No matches"
          description="No route, agent template or preset matches the search."
        />
      ) : (
        <PlacesTable label={TITLE} places={shown} formats={formats} onEdit={onEdit} />
      )}
      <p className="tai-muted" style={{ margin: 0 }}>
        {NOTE}
      </p>
    </>
  );
}

function Places({
  places,
  formats,
  onEdit,
}: {
  readonly places: UseQueryResult<ConversionPlace[]>;
  readonly formats: UseQueryResult<MediaFormat[]>;
  readonly onEdit: (place: ConversionPlace) => void;
}): ReactNode {
  for (const read of [places, formats]) {
    if (read.isLoadingError) {
      return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
    }
  }
  if (places.data === undefined || formats.data === undefined) {
    return <SkeletonRows height={40} data-testid="places-loading" />;
  }
  return <ListedPlaces places={places.data} formats={formats.data} onEdit={onEdit} />;
}

export interface PlacesCardProps {
  /** Says a save in the page's live region. */
  readonly announce: (message: string) => void;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
  /** The page's line of a save that landed with its completion owed. */
  readonly onOwed: OwedEnd;
}

export function PlacesCard({ announce, lineEnds, onOwed }: PlacesCardProps): ReactNode {
  const api = useApi();
  const places = useQuery(conversionPlacesQuery(api));
  const formats = useQuery(mediaFormatsQuery(api));
  const conversions = useQuery(conversionsQuery(api));
  useRegisterRefreshableRead(places);
  const dialogs = useOpenDialog<ConversionPlace>();
  const held = heldDialog(dialogs, lineEnds.failed);
  return (
    <Card>
      <div className="tai-stack">
        <div className="tai-stack tai-stack-2">
          <h2 className="tai-card-title">{TITLE}</h2>
          <p className="tai-muted" style={{ margin: 0 }}>
            {DESCRIPTION}
          </p>
        </div>
        <Places
          places={places}
          formats={formats}
          onEdit={(place) => {
            lineEnds.opened();
            dialogs.open(place);
          }}
        />
      </div>
      {held === null || formats.data === undefined ? null : (
        <LinesDialog
          key={held.key}
          place={held.dialog}
          formats={formats.data}
          conversions={conversions}
          announce={announce}
          onFailed={held.onFailed}
          onOwed={onOwed}
          onClose={held.onClose}
        />
      )}
    </Card>
  );
}
