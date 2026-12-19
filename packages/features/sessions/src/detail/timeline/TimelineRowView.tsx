/** One row of the timeline, by its kind. */
import { memo, type ReactNode } from 'react';

import type { TimelineRow } from '../fold';
import type { RowAct, RowControls } from './row-controls';
import { MessageCard, ReasoningCard } from './rows/AgentCards';
import { BackgroundCard } from './rows/BackgroundCard';
import { CallCard } from './rows/CallCard';
import { EventLine, type ExpiryWords } from './rows/EventLine';
import { FrameCard } from './rows/FrameCard';
import { InputCard } from './rows/InputCard';
import { QuestionCard } from './rows/QuestionCard';
import { SystemLine } from './rows/row-parts';
import { TurnDivider } from './rows/TurnDivider';

/** The session itself, whose line the replay's is. */
const SESSION = { turn: 0 };

export interface TimelineRowViewProps {
  readonly row: TimelineRow;
  readonly position: number;
  readonly controls: RowControls;
  readonly act: RowAct | undefined;
  /** For a question: the card that answers it is on the screen. */
  readonly answerable: boolean;
  readonly expiryWords: ExpiryWords;
}

/** Drawn again only where a prop changed: a row no event changed stays the same object. */
export const TimelineRowView = memo(function TimelineRowView({
  row,
  position,
  controls,
  act,
  answerable,
  expiryWords,
}: TimelineRowViewProps): ReactNode {
  switch (row.kind) {
    case 'event':
      return (
        <EventLine
          row={row}
          position={position}
          controls={controls}
          act={act}
          expiryWords={expiryWords}
        />
      );
    case 'input':
      return <InputCard row={row} />;
    case 'turn':
      return <TurnDivider row={row} controls={controls} />;
    case 'message':
      return <MessageCard row={row} />;
    case 'reasoning':
      return <ReasoningCard row={row} />;
    case 'call':
      return <CallCard row={row} />;
    case 'question':
      return <QuestionCard row={row} answerable={answerable} />;
    case 'background':
      return <BackgroundCard row={row} position={position} controls={controls} act={act} />;
    case 'unpaired':
      return <FrameCard label={row.event.event} frame={row.event} owner={row} />;
    case 'unknown':
      return <FrameCard label="Unknown event" frame={row.raw} />;
    case 'replayed':
      return <SystemLine owner={SESSION}>The history was replayed from the start.</SystemLine>;
  }
});
