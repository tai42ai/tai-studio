/** What does the chosen pair today, and the choice to have the new tool do it instead. */
import type { MediaConversion, MediaFormat } from '@tai42/api-client';
import { Checkbox } from '@tai42/studio-sdk';
import { type ReactNode, useId } from 'react';

import { type ConversionDraft, pairOf } from './conversion-draft';
import { type ConversionList, defaultIn, pairLabel } from './conversion-pairs';

const LINE_STYLE = { margin: 0 } as const;

export interface PairDefaultNoteProps {
  readonly list: ConversionList;
  readonly formats: readonly MediaFormat[];
  readonly conversions: readonly MediaConversion[];
  readonly draft: ConversionDraft;
  readonly onMakeDefault: (makeDefault: boolean) => void;
}

export function PairDefaultNote({
  list,
  formats,
  conversions,
  draft,
  onMakeDefault,
}: PairDefaultNoteProps): ReactNode {
  const lineId = useId();
  const pair = pairOf(draft);
  if (pair === null) return null;
  const label = pairLabel(formats, pair);
  const current = defaultIn(conversions, list, pair);
  if (current !== undefined) {
    return (
      <div className="tai-stack tai-stack-2">
        <p id={lineId} role="status" style={LINE_STYLE}>
          {current.loaded
            ? `${label} is done by ${current.tool} today.`
            : `${label} is set to ${current.tool}, but that tool is not running here.`}
        </p>
        {draft.tool === null ? null : (
          <Checkbox
            label={`Use ${draft.tool} instead`}
            checked={draft.makeDefault}
            onCheckedChange={onMakeDefault}
            aria-describedby={lineId}
          />
        )}
      </div>
    );
  }
  const everyones = defaultIn(conversions, 'everyone', pair);
  if (everyones === undefined || draft.tool === null) return null;
  return (
    <p role="status" style={LINE_STYLE}>
      {`For everyone, ${label} is done by ${everyones.tool}. Your routes, agent templates and presets will use ${draft.tool} instead.`}
    </p>
  );
}
