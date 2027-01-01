/** One list's conversions, a row each: its pair, its tool, the pair's default, and its acts. */
import type { MediaConversion, MediaFormat } from '@tai42/api-client';
import {
  Badge,
  badgeTriggerStyle,
  Button,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  Tooltip,
  TR,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { type ConversionList, pairLabel, samePair } from './conversion-pairs';
import { formatLabel } from './formats';
import { NotLoadedBadge } from './NotLoadedBadge';
import { readAgainAfterConversionWrite } from './reads';
import type { FocusTargets } from './useFocusTargets';

const toolTriggerStyle: CSSProperties = { ...badgeTriggerStyle, color: 'inherit' };

/** What tells one conversion of a list from the others. */
const conversionKey = ({ from_format, to_format, tool }: MediaConversion): string =>
  `${from_format} ${to_format} ${tool}`;

/** The names a row's elements take the focus under. */
export const rowTarget = (row: MediaConversion): string => `row ${conversionKey(row)}`;
const defaultTarget = (row: MediaConversion): string => `default ${conversionKey(row)}`;
const removeTarget = (row: MediaConversion): string => `remove ${conversionKey(row)}`;

/**
 * The Remove that takes the focus once `removed` leaves `rows`: the next row's, else the last
 * one's; `undefined` where no row is left.
 */
export function removeTargetAfter(
  rows: readonly MediaConversion[],
  removed: MediaConversion,
): string | undefined {
  const at = rows.findIndex((row) => conversionKey(row) === conversionKey(removed));
  const next = rows[at + 1] ?? rows[at - 1];
  return next === undefined ? undefined : removeTarget(next);
}

export interface ConversionsTableProps {
  readonly title: string;
  readonly list: ConversionList;
  /** The list's conversions, in the order they stand. */
  readonly rows: readonly MediaConversion[];
  readonly formats: readonly MediaFormat[];
  /** Whether the reader may change the list. */
  readonly canWrite: boolean;
  readonly focus: FocusTargets;
  /** The card's line of a refused write. */
  readonly lineEnds: WriteLineEnds;
  readonly announce: (message: string) => void;
  readonly onRemove: (conversion: MediaConversion) => void;
}

function ToolCell({ conversion }: { readonly conversion: MediaConversion }): ReactNode {
  const { tool, loaded, in_reach: inReach } = conversion;
  if (!loaded) {
    return (
      <span className="tai-row">
        <span>{tool}</span>
        <NotLoadedBadge />
      </span>
    );
  }
  if (inReach) return tool;
  return (
    <Tooltip content="You cannot run this tool">
      <button type="button" style={toolTriggerStyle}>
        {tool}
      </button>
    </Tooltip>
  );
}

function MakeDefaultButton({
  conversion,
  list,
  formats,
  focus,
  lineEnds,
  announce,
}: { readonly conversion: MediaConversion } & Pick<
  ConversionsTableProps,
  'list' | 'formats' | 'focus' | 'lineEnds' | 'announce'
>): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { tool } = conversion;
  const pair = pairLabel(formats, conversion);
  const change = useMutation({
    mutationFn: () =>
      list === 'everyone'
        ? api.setDefaultMediaConversion(conversion, tool)
        : api.setMyDefaultMediaConversion(conversion, tool),
    onSuccess: async () => {
      await readAgainAfterConversionWrite(queryClient);
      announce(`Default for ${pair}: ${tool}`);
      focus.focusOn(defaultTarget(conversion));
    },
    onError: (error) => {
      lineEnds.failed({
        error,
        scope: 'set default conversion',
        about: `make ${tool} the default for ${pair}`,
      });
    },
  });
  return (
    <Button
      type="button"
      aria-label={`Make default: ${tool} for ${pair}`}
      pending={change.isPending}
      pendingLabel="Saving"
      onClick={() => {
        lineEnds.opened();
        change.mutate();
      }}
    >
      Make default
    </Button>
  );
}

function ConversionRow({
  conversion,
  table,
}: {
  readonly conversion: MediaConversion;
  readonly table: ConversionsTableProps;
}): ReactNode {
  const { list, rows, formats, canWrite, focus, lineEnds, announce, onRemove } = table;
  const { from_format: from, to_format: to, tool } = conversion;
  const hasOthers = rows.filter((row) => samePair(row, conversion)).length > 1;
  let standing: ReactNode = null;
  if (hasOthers && conversion.is_default) {
    standing = (
      <span ref={focus.targetRef(defaultTarget(conversion))} tabIndex={-1}>
        <Badge variant="primary">Default</Badge>
      </span>
    );
  } else if (hasOthers && canWrite) {
    standing = (
      <MakeDefaultButton
        conversion={conversion}
        list={list}
        formats={formats}
        focus={focus}
        lineEnds={lineEnds}
        announce={announce}
      />
    );
  }
  return (
    <TR ref={focus.targetRef(rowTarget(conversion))} tabIndex={-1}>
      <TD>{formatLabel(formats, from)}</TD>
      <TD>{formatLabel(formats, to)}</TD>
      <TD>
        <ToolCell conversion={conversion} />
      </TD>
      <TD>{standing}</TD>
      <TD>
        {canWrite ? (
          <Button
            ref={focus.targetRef(removeTarget(conversion))}
            type="button"
            variant="ghost"
            aria-label={`Remove ${tool} for ${pairLabel(formats, conversion)}`}
            onClick={() => {
              onRemove(conversion);
            }}
          >
            Remove
          </Button>
        ) : null}
      </TD>
    </TR>
  );
}

export function ConversionsTable(props: ConversionsTableProps): ReactNode {
  const { title, rows } = props;
  return (
    <ScrollRegion label={title}>
      <Table aria-label={title}>
        <THead>
          <TR>
            <TH>From</TH>
            <TH>To</TH>
            <TH>Tool</TH>
            <TH>Default</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((conversion) => (
            <ConversionRow key={conversionKey(conversion)} conversion={conversion} table={props} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
