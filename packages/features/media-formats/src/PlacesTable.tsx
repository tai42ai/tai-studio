/** The places' table: each place, whose it is, and what it converts with which tool. */
import type { ConversionPlace, ConversionPlaceLine, MediaFormat } from '@tai42/api-client';
import {
  Button,
  ownsRecord,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { pairLabel } from './conversion-pairs';
import { NotLoadedBadge } from './NotLoadedBadge';
import { kindLabel, PRESET_KIND, PRESET_RESULT } from './place-kinds';

function PlaceLine({
  line,
  formats,
}: {
  readonly line: ConversionPlaceLine;
  readonly formats: readonly MediaFormat[];
}): ReactNode {
  const { tool, loaded } = line;
  return (
    <div className="tai-row">
      <span>
        {pairLabel(formats, line)}
        <span className="tai-muted">
          {` · ${tool ?? 'no tool, so these files are not converted'}`}
        </span>
      </span>
      {tool === null || loaded ? null : <NotLoadedBadge />}
    </div>
  );
}

function Converts({
  place: { kind, conversions },
  formats,
}: {
  readonly place: ConversionPlace;
  readonly formats: readonly MediaFormat[];
}): ReactNode {
  if (conversions.length === 0) return <span className="tai-muted">none</span>;
  return (
    <div className="tai-stack tai-stack-2">
      {conversions.map((line) => (
        <PlaceLine key={line.from_format} line={line} formats={formats} />
      ))}
      {kind === PRESET_KIND ? <span className="tai-muted">{PRESET_RESULT}</span> : null}
    </div>
  );
}

export interface PlacesTableProps {
  /** The table's accessible name. */
  readonly label: string;
  readonly places: readonly ConversionPlace[];
  readonly formats: readonly MediaFormat[];
  readonly onEdit: (place: ConversionPlace) => void;
}

export function PlacesTable({ label, places, formats, onEdit }: PlacesTableProps): ReactNode {
  const { state } = useCapabilities();
  return (
    <ScrollRegion label={label}>
      <Table aria-label={label}>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Kind</TH>
            <TH>Owner</TH>
            <TH>Converts</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {places.map((place) => (
            <TR key={`${place.kind}/${place.name}`}>
              <TD>{place.name}</TD>
              <TD>{kindLabel(place.kind)}</TD>
              <TD>{ownsRecord(state, place.owner) ? 'You' : place.owner_display_name}</TD>
              <TD>
                <Converts place={place} formats={formats} />
              </TD>
              <TD>
                {place.editable ? (
                  <Button
                    type="button"
                    aria-label={`Edit ${place.name}`}
                    onClick={() => {
                      onEdit(place);
                    }}
                  >
                    Edit
                  </Button>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
