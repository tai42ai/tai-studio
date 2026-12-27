/**
 * The card of one question and its per-format dispatch.
 *
 * UNTRUSTED PAYLOADS: `interaction.question`, `interaction.payload`, every `format_payload` value,
 * every typed block and every `interaction.media` item arrive from callbacks and are UNTRUSTED.
 * They render ALWAYS as text through DS components (React escapes them) — never as HTML, never a
 * `dangerouslySetInnerHTML` sink. Images render through a per-item scheme gate (`MediaGallery`);
 * links through the scheme-gated `ExternalLinkButton`. Pinned by the XSS tests.
 */
import type { AnswerFormat, InteractionAnswerBody } from '@tai42/api-client';
import type { ReactNode } from 'react';
import { useRef } from 'react';

import type { StreamInteraction } from '../../hooks/interactions-stream';
import { Badge } from '../badge';
import { CodeBlock } from '../code-block';
import { useFocusReturnOnLeave } from '../focus-return';
import { OutsideAccessNote } from '../outside-access-note';
import { Button, Card, ErrorState } from '../primitives';
import { ConfirmAnswer } from './confirm-answer';
import { ExternalLinkCard } from './external-link-card';
import { FormAnswer, type FormAnswerProps } from './form-answer';
import { FreeAnswer } from './free-answer';
import { MalformedPayload } from './malformed-payload';
import { MediaGallery } from './media-gallery';
import {
  answerControlStyle,
  answeredStyle,
  attributionStyle,
  cancelRowStyle,
  cardBodyStyle,
  promptStyle,
} from './renderer-styles';
import { SelectAnswer } from './select-answer';
import { TextAnswer } from './text-answer';

/**
 * A NON-actionable pending card for an external question that is answered by a
 * signed server-to-server callback, never by a human. The browser confirm page is
 * suppressed server-side, so the clickable external-link card would be a dead link;
 * this shows a plain "awaiting" status instead and flips to answered when the
 * signed callback resolves the interaction (its `interaction.answered` frame).
 */
export function VerifiedCallbackPending(): ReactNode {
  return (
    <div role="status" data-testid="verified-callback-pending" style={answeredStyle}>
      <Badge variant="neutral">Pending</Badge>
      <span style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}>
        awaiting a verified server callback
      </span>
    </div>
  );
}

/**
 * Secondary attribution badges on a card: `recipient` (the channel delivery
 * address, labeled "to"), `audience` (the addressed user_id, labeled "for"), and
 * `origin` (the asking tool run's id, labeled "run"). Each is `null` when unset — an
 * unset field renders nothing, and with none set the block is omitted entirely so a
 * plain card is unchanged.
 */
function Attribution({ interaction }: { readonly interaction: StreamInteraction }): ReactNode {
  const { recipient, audience, origin } = interaction;
  if (recipient === null && audience === null && origin === null) return null;
  return (
    <div data-testid="interaction-attribution" style={attributionStyle}>
      {recipient !== null ? (
        <span data-testid="interaction-recipient">
          <Badge variant="neutral">to {recipient}</Badge>
        </span>
      ) : null}
      {audience !== null ? (
        <span data-testid="interaction-audience">
          <Badge variant="neutral">for {audience}</Badge>
        </span>
      ) : null}
      {origin !== null ? (
        <span data-testid="interaction-origin">
          <Badge variant="neutral">run {origin}</Badge>
        </span>
      ) : null}
    </div>
  );
}

/**
 * What is asked: the question's text, then a structured ask's payload whole as formatted JSON,
 * never read for a key. Either is left out where the ask has none.
 */
function Ask({ interaction }: { readonly interaction: StreamInteraction }): ReactNode {
  const { question, payload } = interaction;
  return (
    <>
      {question !== '' ? (
        <p dir="auto" style={promptStyle}>
          {question}
        </p>
      ) : null}
      {payload !== null ? <CodeBlock code={JSON.stringify(payload, null, 2)} /> : null}
    </>
  );
}

export interface InteractionCardProps {
  readonly interaction: StreamInteraction;
  /**
   * Whether the session may answer. Where it may not, a line stands for the answer's controls;
   * an `external` question, which sends nothing through the answer route, is drawn the same.
   */
  readonly mayAnswer: boolean;
  /** Send the answer: a format's value, or a person's typed text. */
  readonly onSubmit: (body: InteractionAnswerBody) => void;
  /** A submit began on this card, before the answer's own checks. */
  readonly onSubmitStart: () => void;
  /** Open the page's withdraw-confirm for this pending question. Omitted → no action. */
  readonly onCancel?: () => void;
  /** The answer is being sent: the card takes no other, and the pressed button says so. */
  readonly pending: boolean;
  /** The refusal of the last send, shown under the control; `null` for none. */
  readonly failure: string | null;
}

/**
 * One question's card: the (escaped) ask plus the format's control while it is open, with
 * a refused answer's text under that control, flipping to a compact "Answered"
 * state once `interaction.answered` is set. A
 * `sensitive` question adds a "content not stored" note there, since its answer
 * body is never persisted server-side. The card itself disappears when the stream
 * drops the interaction (`interaction.removed`) — that lifecycle is owned by
 * `useInteractionsStream`, not this component.
 *
 * An open card also carries a quiet "Cancel question" ghost action when the page
 * supplies `onCancel`: it withdraws the ask without answering it. An answered card
 * is already terminal, so there is nothing to withdraw. The confirm dialog and the
 * cancel request itself are owned by the page, not this card.
 */
export function InteractionCard({
  interaction,
  mayAnswer,
  onSubmit,
  onSubmitStart,
  onCancel,
  pending,
  failure,
}: InteractionCardProps): ReactNode {
  return (
    <Card>
      <div
        style={cardBodyStyle}
        data-testid="interaction-card"
        data-interaction-id={interaction.interaction_id}
      >
        <Ask interaction={interaction} />
        {interaction.media !== null && interaction.media.length > 0 ? (
          <MediaGallery media={interaction.media} />
        ) : null}
        {interaction.channel !== null ? (
          <div data-testid="interaction-channel">
            <Badge variant="neutral">via {interaction.channel}</Badge>
          </div>
        ) : null}
        <Attribution interaction={interaction} />
        {interaction.answered ? (
          <div role="status" data-testid="interaction-answered" style={answeredStyle}>
            <Badge variant="success">Answered</Badge>
            {interaction.sensitive ? (
              <span
                data-testid="interaction-sensitive-note"
                style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
              >
                content not stored
              </span>
            ) : null}
          </div>
        ) : (
          <OpenQuestion
            interaction={interaction}
            mayAnswer={mayAnswer}
            onSubmit={onSubmit}
            onSubmitStart={onSubmitStart}
            onCancel={onCancel}
            pending={pending}
            failure={failure}
          />
        )}
      </div>
    </Card>
  );
}

const ANSWERING_CONTROL = [
  'button:enabled',
  'input:enabled:not([type="hidden"])',
  'select:enabled',
  'textarea:enabled',
  'a[href]',
].join(', ');

/**
 * The control that answers the card's open question: the first of its answer's controls, or
 * its link; none where the question is answered, resolved by a callback or has no control, or
 * where the session may not answer it.
 */
export function answeringControlOf(card: HTMLElement): HTMLElement | undefined {
  const answer = card.querySelector('[data-answer-control]');
  return answer?.querySelector<HTMLElement>(ANSWERING_CONTROL) ?? undefined;
}

/**
 * What an open question adds to its card: the control, under the notice of a malformed wording,
 * or the line of a session that may not answer; and the withdraw action. It leaves as the answer lands, and returns the focus it holds to the card.
 */
function OpenQuestion({ mayAnswer, onCancel, ...control }: InteractionCardProps): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(rootRef);
  const { interaction } = control;
  return (
    <div ref={rootRef} style={cardBodyStyle}>
      {mayAnswer || interaction.answer_format === 'external' ? (
        <>
          {interaction.wording?.malformed === true ? (
            <MalformedPayload message="This question's wording is malformed: the default words are shown." />
          ) : null}
          <div data-answer-control="" dir="auto" style={answerControlStyle}>
            <AnswerControl {...control} />
          </div>
        </>
      ) : (
        <OutsideAccessNote>Answering this question is outside your access.</OutsideAccessNote>
      )}
      {onCancel !== undefined ? (
        <div style={cancelRowStyle}>
          <Button
            type="button"
            variant="ghost"
            disabled={control.pending}
            data-testid="interaction-cancel"
            onClick={onCancel}
          >
            Cancel question
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * An open question's control with the refusal of its last send. A `free` question sends the
 * typed text; every other format sends its value.
 */
function AnswerControl({
  interaction,
  onSubmit,
  onSubmitStart,
  pending,
  failure,
}: Omit<InteractionCardProps, 'mayAnswer' | 'onCancel'>): ReactNode {
  if (interaction.answer_format === 'free') {
    return (
      <FreeAnswer
        pending={pending}
        failure={failure}
        onSubmitText={(text) => {
          onSubmit({ answer_text: text });
        }}
      />
    );
  }
  return (
    <>
      <FormatBody
        interaction={interaction}
        format={interaction.answer_format}
        onSubmit={(answer) => {
          onSubmit({ answer });
        }}
        onSubmitStart={onSubmitStart}
        pending={pending}
      />
      {failure !== null ? <ErrorState message={failure} /> : null}
    </>
  );
}

/** Dispatch an open question to the renderer of its value `format`. */
function FormatBody({
  interaction,
  format,
  onSubmit,
  onSubmitStart,
  pending,
}: FormAnswerProps & {
  readonly format: Exclude<AnswerFormat, 'free'>;
}): ReactNode {
  switch (format) {
    case 'text':
      return <TextAnswer interaction={interaction} onSubmit={onSubmit} pending={pending} />;
    case 'confirm':
      return <ConfirmAnswer interaction={interaction} onSubmit={onSubmit} pending={pending} />;
    case 'select':
      return <SelectAnswer interaction={interaction} onSubmit={onSubmit} pending={pending} />;
    case 'form':
      return (
        <FormAnswer
          interaction={interaction}
          onSubmit={onSubmit}
          onSubmitStart={onSubmitStart}
          pending={pending}
        />
      );
    case 'external':
      // A server-verified external question is resolved by a signed callback, not
      // the human — render a non-actionable pending status, never the clickable
      // (and here dead) external-link card.
      return interaction.server_verified === true ? (
        <VerifiedCallbackPending />
      ) : (
        <ExternalLinkCard interaction={interaction} />
      );
  }
}
