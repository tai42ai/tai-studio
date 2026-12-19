/**
 * The question card as a page mounts it: over `useAnswerInteraction` and a stub client, with the
 * question built as the client hands it up.
 */
import type {
  ApiClient,
  DisplayBlock,
  FormData,
  FormOption,
  FormPage,
  FormReactions,
  InteractionMediaItem,
  ParsedBlock,
  Wording,
} from '@tai42/api-client';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

import type { StreamInteraction } from '../../hooks/interactions-stream';
import { useAnswerInteraction } from '../../hooks/useAnswerInteraction';
import { ApiProvider } from '../../hooks/useApi';
import { UnauthorizedProvider } from '../../hooks/useUnauthorized';
import { InteractionCard } from './interaction-card';

type Malformed = Extract<ParsedBlock<never>, { malformed: true }>;

/** A block the client could not parse. */
export const MALFORMED: Malformed = { malformed: true, reason: 'Invalid input' };

type SentOption = Pick<FormOption, 'value'> & Partial<FormOption>;

export interface SentData {
  readonly values?: FormData['values'];
  readonly options?: Readonly<Record<string, readonly SentOption[]>>;
}

type SentElement =
  | { readonly kind: 'field'; readonly name: string }
  | (Pick<DisplayBlock, 'kind'> & Partial<DisplayBlock>);

type SentPage = Pick<FormPage, 'title'> &
  Partial<Pick<FormPage, 'kind' | 'button_label'>> & { readonly elements: readonly SentElement[] };

type SentMedia = Pick<InteractionMediaItem, 'kind' | 'url'> & Partial<InteractionMediaItem>;

type TypedMember = 'data' | 'pages' | 'reactions' | 'wording' | 'media';

/** A question with the members its sender set; every other member is at its default. */
export interface SentQuestion extends Partial<Omit<StreamInteraction, TypedMember>> {
  readonly data?: SentData | Malformed;
  readonly pages?: readonly SentPage[] | Malformed;
  readonly reactions?: Partial<FormReactions> | Malformed;
  readonly wording?: Wording | Malformed;
  readonly media?: readonly (SentMedia | Malformed)[];
}

function parsed<S extends object, T>(
  sent: S | Malformed | undefined,
  complete: (sent: S) => T,
): ParsedBlock<T> | null {
  if (sent === undefined) return null;
  if ('malformed' in sent) return sent;
  return { malformed: false, value: complete(sent) };
}

const completeData = ({ values = {}, options = {} }: SentData): FormData => ({
  values,
  options: Object.fromEntries(
    Object.entries(options).map(([field, choices]) => [
      field,
      choices.map((choice) => ({ label: null, description: null, ...choice })),
    ]),
  ),
});

const completePage = ({ elements, ...page }: SentPage): FormPage => ({
  kind: 'input',
  button_label: null,
  ...page,
  elements: elements.map((element) =>
    element.kind === 'field'
      ? element
      : { alt: null, slot: null, src: null, text: null, ...element },
  ),
});

export function question({
  data,
  pages,
  reactions,
  wording,
  media,
  ...frame
}: SentQuestion): StreamInteraction {
  return {
    interaction_id: 'q-1',
    group_id: 'g-1',
    question: '',
    answer_format: 'text',
    format_payload: {},
    created_at: '2026-07-04T00:00:00Z',
    timeout_at: '2026-07-04T00:05:00Z',
    sensitive: false,
    server_verified: null,
    channel: null,
    recipient: null,
    origin: null,
    audience: null,
    payload: null,
    answered: false,
    ...frame,
    data: parsed(data, completeData),
    pages: parsed(pages, (sent) => sent.map(completePage)),
    reactions: parsed(reactions, (sent) => ({
      field_changed: [],
      page_advanced: [],
      submitted: false,
      choices: [],
      ...sent,
    })),
    wording: parsed(wording, (sent) => sent),
    media:
      media?.map((item) =>
        'malformed' in item
          ? item
          : { malformed: false, value: { caption: null, filename: null, ...item } },
      ) ?? null,
  };
}

/** The served-media grammar the injected client carries. */
const constants = {
  MEDIA_ROUTE_PREFIX: '/api/interactions/media/',
  MEDIA_ID_PATTERN: '[A-Za-z0-9_-]{43}',
};

function CardHost({
  interaction,
  onCancel,
}: {
  readonly interaction: StreamInteraction;
  readonly onCancel?: () => void;
}): ReactNode {
  const { submit, reset, pending, failure } = useAnswerInteraction(interaction.interaction_id);
  return (
    <InteractionCard
      interaction={interaction}
      onSubmit={submit}
      onSubmitStart={reset}
      onCancel={onCancel}
      pending={pending}
      failure={failure}
    />
  );
}

export interface CardOptions {
  readonly answer?: ApiClient['answerInteraction'];
  readonly react?: ApiClient['reactInteraction'];
  readonly baseUrl?: string;
  readonly onCancel?: () => void;
  readonly onUnauthorized?: () => void;
}

/** Mount the card of `interaction`; `update` hands it the question's next state. */
export function renderCard(
  interaction: StreamInteraction,
  {
    answer = vi.fn().mockResolvedValue(undefined),
    react,
    baseUrl = '',
    onCancel,
    onUnauthorized = () => undefined,
  }: CardOptions = {},
): { container: HTMLElement; update: (next: StreamInteraction) => void } {
  const client = {
    baseUrl,
    constants,
    answerInteraction: answer,
    reactInteraction: react,
  } as unknown as ApiClient;
  const { container, rerender } = render(
    <CardHost interaction={interaction} onCancel={onCancel} />,
    {
      wrapper: ({ children }: { readonly children: ReactNode }) => (
        <UnauthorizedProvider value={onUnauthorized}>
          <ApiProvider value={client}>{children}</ApiProvider>
        </UnauthorizedProvider>
      ),
    },
  );
  return {
    container,
    update: (next) => {
      rerender(<CardHost interaction={next} onCancel={onCancel} />);
    },
  };
}

/** An inert markup payload the XSS pins assert is never mounted as a live sink. */
export const XSS = "<script>window.__xss='pwned'</script>";
