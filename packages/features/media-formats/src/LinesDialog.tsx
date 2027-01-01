/** The dialog that sets the lines of one place: which formats its files are converted from and to. */
import type { ConversionPlace, MediaConversion, MediaFormat } from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  FormDialog,
  type OwedEnd,
  Skeleton,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { offeredPairs, pairLabel } from './conversion-pairs';
import { LineRows } from './LineRows';
import { type DraftLine, draftLines, emptySide } from './lines-draft';
import { placeSentence } from './place-kinds';
import { readAgainAfterLinesWrite } from './reads';
import { useLineFocus } from './useLineFocus';

const SCOPE = 'save conversions';

/** Holds a Save back; its words stand under the rows it is about. */
const HALF_FILLED = new Error('A line is half filled.');

export interface LinesDialogProps {
  readonly place: ConversionPlace;
  readonly formats: readonly MediaFormat[];
  /** The read of both lists of conversions, which says what a line may take. */
  readonly conversions: UseQueryResult<MediaConversion[]>;
  readonly announce: (message: string) => void;
  /** Told each refusal, for the page's line once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  /** Told the server's text of a save that landed with its completion owed. */
  readonly onOwed: OwedEnd;
  readonly onClose: () => void;
}

export function LinesDialog({
  place,
  formats,
  conversions,
  announce,
  onFailed,
  onOwed,
  onClose,
}: LinesDialogProps): ReactNode {
  const { kind, name } = place;
  const api = useApi();
  const queryClient = useQueryClient();
  const focus = useLineFocus();
  const [lines, setLines] = useState<readonly DraftLine[]>(() => draftLines(place.conversions));
  const offered = conversions.data === undefined ? undefined : offeredPairs(conversions.data);
  const nothingToSet = offered?.length === 0 && place.conversions.length === 0;
  const sentence = placeSentence(place);

  const save = async (): Promise<void> => {
    for (const line of lines) {
      const side = emptySide(line);
      if (side === undefined) continue;
      focus.toBox(line.id, side);
      setLines(lines.map((each) => ({ ...each, told: emptySide(each) !== undefined })));
      throw HALF_FILLED;
    }
    const set = lines.map(({ from, to }) => ({ from_format: from, to_format: to }));
    try {
      await api.setPlaceConversions(kind, name, { conversions: set });
    } catch (error) {
      if (api.isCompletionOwedError(error)) {
        onOwed(errorMessage(error), readAgainAfterLinesWrite(queryClient, place));
        return;
      }
      onFailed({ error, scope: SCOPE, about: `save the conversions of ${name}` });
      throw error;
    }
    await readAgainAfterLinesWrite(queryClient, place);
    const converted = set.map((pair) => pairLabel(formats, pair)).join(', ');
    announce(`${name} now converts ${converted === '' ? 'nothing' : converted}`);
  };

  let body: ReactNode;
  if (conversions.isLoadingError) {
    body = (
      <ErrorState
        message={errorMessage(conversions.error)}
        onRetry={() => void conversions.refetch()}
      />
    );
  } else if (offered === undefined) {
    body = (
      <div data-testid="lines-loading">
        <Skeleton height={40} />
      </div>
    );
  } else if (nothingToSet) {
    body = <p style={{ margin: 0 }}>No conversion is ready to use. Add one on this page first.</p>;
  } else {
    body = (
      <LineRows
        lines={lines}
        formats={formats}
        offered={offered}
        focus={focus}
        onChange={setLines}
      />
    );
  }

  return (
    <FormDialog
      title={`Conversions of ${name}`}
      description={`Choose the formats ${name} converts. The original file is always kept.`}
      submitLabel="Save"
      pendingLabel="Saving"
      submitDisabled={offered === undefined || nothingToSet}
      errorScope={SCOPE}
      failureShownInBody={(error) => error === HALF_FILLED}
      refreshNoun="conversions"
      refreshReads={[conversions]}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="tai-stack">
        {sentence === undefined ? null : <p style={{ margin: 0 }}>{sentence}</p>}
        {body}
      </div>
    </FormDialog>
  );
}
