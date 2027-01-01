import { apiRoutes, type MeProjection, type ParsedSessionEvent } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders, sessionsProjection } from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents, replayedTimeline, type Timeline } from '../fold';
import { sessionFrame } from '../fold/test-utils';
import { QuestionCards } from './QuestionCards';
import { type Inbox, notConfigured, page, question, scriptedInbox, settle } from './test-utils';
import { useSessionQuestions } from './use-session-questions';

const asked = (id: string): ParsedSessionEvent =>
  sessionFrame(
    'ask',
    {
      ask_id: id,
      question: `Question ${id}`,
      answer_format: 'text',
      expiry_at: '2026-12-01T10:00:00Z',
    },
    { turn: 1 },
  );

const answered = (id: string): ParsedSessionEvent =>
  sessionFrame('ask.answered', { ask_id: id, by: 'u-test' }, { turn: 1 });

const withdrawn = (id: string): ParsedSessionEvent =>
  sessionFrame('ask.withdrawn', { ask_id: id, cause: 'stopped' }, { turn: 1 });

const expired = (id: string): ParsedSessionEvent =>
  sessionFrame('ask.expired', { ask_id: id }, { turn: 1 });

const log = (...events: readonly ParsedSessionEvent[]): Timeline =>
  foldSessionEvents(EMPTY_TIMELINE, events);

function Detail({ timeline }: { readonly timeline: Timeline }): ReactNode {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const questions = useSessionQuestions('ses-1', timeline);
  return (
    <FailedRefreshBoundary noun="session">
      <h1 ref={titleRef} tabIndex={-1}>
        Agent v1
      </h1>
      <output aria-label="Framed">{[...questions.framed].join(' ')}</output>
      <QuestionCards questions={questions} titleRef={titleRef} />
      <textarea aria-label="Message" />
    </FailedRefreshBoundary>
  );
}

/** A session admitting every write. */
const ADMIN: MeProjection = { ...sessionsProjection('GET', 'POST'), admin: true };

/** Mount the detail; `show` hands it the session's next timeline. */
async function open(
  inbox: Inbox,
  timeline: Timeline = EMPTY_TIMELINE,
  client: Parameters<typeof renderWithProviders>[1]['client'] = {},
  projection: MeProjection = ADMIN,
) {
  const { rerender } = renderWithProviders(<Detail timeline={timeline} />, {
    client: { ...inbox.client, ...client },
    projection,
  });
  const show = (next: Timeline): Promise<void> =>
    settle(() => {
      rerender(<Detail timeline={next} />);
    });
  return { show };
}

const cards = (): HTMLElement[] => screen.queryAllByTestId('interaction-card');
const cardIds = (): (string | undefined)[] => cards().map((card) => card.dataset.interactionId);
const cardOf = (id: string): HTMLElement => {
  const card = cards().find((held) => held.dataset.interactionId === id);
  if (card === undefined) throw new Error(`no card of ${id}`);
  return card;
};
const answerOf = (id: string): HTMLElement => within(cardOf(id)).getByRole('textbox');

beforeEach(() => {
  // No wait before a connection is made again.
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the cards of a session', () => {
  it('draws one per pending question of the log, the newest last, whatever the inbox order', async () => {
    const inbox = scriptedInbox(
      question('c'),
      question('other-session'),
      question('b'),
      question('a'),
    );
    await open(inbox, log(asked('a'), asked('b'), answered('b'), asked('c')));
    await settle();
    expect(cardIds()).toEqual(['a', 'c']);
  });

  it('reads every page of the inbox in turn', async () => {
    const inbox = scriptedInbox();
    inbox.list.mockImplementation((cursor) =>
      Promise.resolve(cursor === undefined ? page([question('a')], 'p2') : page([question('b')])),
    );
    await open(inbox, log(asked('a'), asked('b')));
    await settle();
    expect(cardIds()).toEqual(['a', 'b']);
    expect(inbox.list.mock.calls.slice(-2).map(([cursor]) => cursor)).toEqual([undefined, 'p2']);
  });

  it('draws the card once the frame of a question already asked arrives', async () => {
    const inbox = scriptedInbox();
    await open(inbox, log(asked('a')));
    await settle();
    expect(cards()).toHaveLength(0);
    expect(screen.getByLabelText('Framed')).toHaveTextContent('');
    await inbox.emit('interaction.add', question('a'));
    expect(cardIds()).toEqual(['a']);
    expect(screen.getByLabelText('Framed')).toHaveTextContent('a');
  });

  it('draws the card once the log asks a question whose frame is held', async () => {
    const inbox = scriptedInbox();
    const { show } = await open(inbox);
    await settle();
    await inbox.emit('interaction.add', question('a'));
    expect(cards()).toHaveLength(0);
    await show(log(asked('a')));
    expect(cardIds()).toEqual(['a']);
  });

  it('reads the inbox again at a reconnect and when the window regains focus', async () => {
    const inbox = scriptedInbox();
    await open(inbox, log(asked('a'), asked('b')));
    await settle();
    inbox.hold(question('a'));
    await inbox.drop();
    await settle();
    expect(inbox.stream).toHaveBeenCalledTimes(2);
    expect(cardIds()).toEqual(['a']);
    inbox.hold(question('a'), question('b'));
    refocusWindow();
    await settle();
    expect(cardIds()).toEqual(['a', 'b']);
    expect(inbox.stream).toHaveBeenCalledTimes(2);
  });

  it('is a status region that stands before any card', async () => {
    const inbox = scriptedInbox();
    const { show } = await open(inbox);
    await settle();
    const region = screen.getByText('Agent v1').parentElement?.querySelector('[role="status"]');
    expect(region).toBeEmptyDOMElement();
    expect(region).toHaveAttribute('aria-atomic', 'false');
    await inbox.emit('interaction.add', question('a'));
    await show(log(asked('a')));
    expect(region).toContainElement(cards()[0] ?? null);
  });
});

describe('the states of the read', () => {
  it('says why the first read failed and reads again on Retry', async () => {
    const inbox = scriptedInbox();
    inbox.list.mockRejectedValue(new Error('the inbox is down'));
    await open(inbox, log(asked('a')));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('the inbox is down');
    inbox.list.mockResolvedValue(page([question('a')]));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(cardIds()).toEqual(['a']);
  });

  it('keeps the cards through a failed re-read, which the refresh line says', async () => {
    const inbox = scriptedInbox(question('a'));
    await open(inbox, log(asked('a')));
    await settle();
    inbox.list.mockRejectedValue(new Error('the inbox is down'));
    await inbox.drop();
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not refresh session: the inbox is down',
    );
    expect(cardIds()).toEqual(['a']);
  });

  it('says the server text where questions are not live', async () => {
    const inbox = scriptedInbox();
    inbox.stream.mockRejectedValue(notConfigured('set the interactions store'));
    await open(inbox);
    await settle();
    expect(
      screen.getByText('Questions are not live on this deployment: set the interactions store'),
    ).toBeInTheDocument();
    expect(inbox.stream).toHaveBeenCalledTimes(1);
  });

  it('keeps the cards and says nothing while the stream reconnects', async () => {
    const inbox = scriptedInbox(question('a'));
    await open(inbox, log(asked('a')));
    await settle();
    inbox.stream.mockRejectedValue(new Error('connection refused'));
    await inbox.drop();
    expect(cardIds()).toEqual(['a']);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/connection refused/)).toBeNull();
  });

  it('says that a frame of the stream could not be read', async () => {
    const inbox = scriptedInbox();
    await open(inbox, log(asked('a')));
    await settle();
    await inbox.emit('interaction.add', 'not a frame');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'malformed interaction frame: interaction.add',
    );
  });
});

describe('an answer', () => {
  it('is sent from its own card, which reads Answered until the log ends the question', async () => {
    const inbox = scriptedInbox(question('a'), question('b'));
    const answerInteraction = vi.fn().mockResolvedValue(undefined);
    const { show } = await open(inbox, log(asked('a'), asked('b')), { answerInteraction });
    await settle();
    await userEvent.type(answerOf('a'), 'Blue');
    await userEvent.click(within(cardOf('a')).getByRole('button', { name: 'Submit' }));
    expect(answerInteraction).toHaveBeenCalledExactlyOnceWith('a', { answer: 'Blue' });
    await inbox.emit('interaction.answered', { interaction_id: 'a', group_id: 'g-a' });
    expect(within(cardOf('a')).getByText('Answered')).toBeInTheDocument();
    expect(cardIds()).toEqual(['a', 'b']);
    await show(log(asked('a'), asked('b'), answered('a')));
    expect(cardIds()).toEqual(['b']);
  });

  it('shows its refusal on the card, which stays', async () => {
    const inbox = scriptedInbox(question('a'));
    const answerInteraction = vi.fn().mockRejectedValue(new Error('Interaction already answered'));
    await open(inbox, log(asked('a')), { answerInteraction });
    await settle();
    await userEvent.type(answerOf('a'), 'Blue');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await settle();
    expect(within(cardOf('a')).getByRole('alert')).toHaveTextContent(
      'Interaction already answered',
    );
  });

  it('has no act that withdraws the question', async () => {
    await open(scriptedInbox(question('a')), log(asked('a')));
    await settle();
    expect(cards()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cancel question' })).toBeNull();
  });
});

describe("what the session's grants offer", () => {
  const OUTSIDE = 'Answering this question is outside your access.';
  const READER = sessionsProjection('GET');

  it('a reader sees the question and a line for its answer', async () => {
    await open(scriptedInbox(question('a')), log(asked('a')), {}, READER);
    await settle();
    expect(within(cardOf('a')).getByText('Question a')).toBeInTheDocument();
    expect(within(cardOf('a')).getByText(OUTSIDE)).toBeInTheDocument();
    expect(within(cardOf('a')).queryByRole('textbox')).toBeNull();
  });

  it('a session admitting the answer alone is offered it', async () => {
    const { path, method } = apiRoutes.post_api_interactions_interaction_id_answer;
    await open(
      scriptedInbox(question('a')),
      log(asked('a')),
      {},
      {
        ...READER,
        routes: [...READER.routes, { path, methods: [method] }],
      },
    );
    await settle();
    expect(answerOf('a')).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });

  it('a reader keeps the link of an external question', async () => {
    const link = question('a', {
      answer_format: 'external',
      format_payload: { url: 'https://example.com/sign' },
    });
    await open(scriptedInbox(link), log(asked('a')), {}, READER);
    await settle();
    expect(within(cardOf('a')).getByRole('link')).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });
});

describe('the focus', () => {
  it("moves to the answer of a card drawn before the session's access was known", async () => {
    const me = deferred<MeProjection>();
    await open(scriptedInbox(question('a')), log(asked('a')), { getMe: () => me.promise });
    await settle();
    expect(cardIds()).toEqual(['a']);
    expect(document.body).toHaveFocus();
    await settle(() => {
      me.resolve(ADMIN);
    });
    expect(answerOf('a')).toHaveFocus();
  });

  it('ends on the newest card of the first read', async () => {
    await open(scriptedInbox(question('a'), question('b')), log(asked('a'), asked('b')));
    await settle();
    expect(answerOf('b')).toHaveFocus();
  });

  it('follows the history as it reaches the questions the first read held', async () => {
    const { show } = await open(scriptedInbox(question('a'), question('b')));
    screen.getByRole('heading').focus();
    await settle();
    await show(log(asked('a')));
    expect(answerOf('a')).toHaveFocus();
    await show(log(asked('a'), asked('b')));
    expect(answerOf('b')).toHaveFocus();
  });

  it('stays where the person moved it before a card of the first read appeared', async () => {
    const { show } = await open(scriptedInbox(question('a'), question('b')));
    await settle();
    await show(log(asked('a')));
    await userEvent.click(screen.getByLabelText('Message'));
    await show(log(asked('a'), asked('b')));
    expect(cardIds()).toEqual(['a', 'b']);
    expect(screen.getByLabelText('Message')).toHaveFocus();
  });

  it('stays on another control of the card the person moved to', async () => {
    const { show } = await open(scriptedInbox(question('a'), question('b')));
    await settle();
    await show(log(asked('a')));
    await userEvent.type(answerOf('a'), 'Blue');
    await userEvent.tab();
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toHaveFocus();
    await show(log(asked('a'), asked('b')));
    expect(submit).toHaveFocus();
  });

  it('goes to a card whose question came after the first read, where the person moved it nowhere', async () => {
    const inbox = scriptedInbox();
    await open(inbox, log(asked('a'), asked('b')));
    screen.getByRole('heading').focus();
    await settle();
    await inbox.emit('interaction.add', question('a'));
    expect(answerOf('a')).toHaveFocus();
    inbox.hold(question('a'), question('b'));
    await inbox.drop();
    await settle();
    expect(answerOf('b')).toHaveFocus();
  });

  it('stays in the message the person types, whichever read brings a question', async () => {
    const inbox = scriptedInbox();
    const answerInteraction = vi.fn();
    await open(inbox, log(asked('a'), asked('b')), { answerInteraction });
    await settle();
    const message = screen.getByLabelText('Message');
    await userEvent.type(message, 'Go');
    await inbox.emit('interaction.add', question('a', { answer_format: 'confirm' }));
    expect(cardIds()).toEqual(['a']);
    expect(message).toHaveFocus();
    inbox.hold(question('a', { answer_format: 'confirm' }), question('b'));
    await inbox.drop();
    await settle();
    expect(cardIds()).toEqual(['a', 'b']);
    expect(message).toHaveFocus();
    await userEvent.keyboard(' on');
    expect(message).toHaveValue('Go on');
    expect(answerInteraction).not.toHaveBeenCalled();
  });

  it('stays in the answer the person types on the card that was given it', async () => {
    const inbox = scriptedInbox(question('a'));
    await open(inbox, log(asked('a'), asked('b')));
    await settle();
    expect(answerOf('a')).toHaveFocus();
    await userEvent.keyboard('Blu');
    await inbox.emit('interaction.add', question('b', { answer_format: 'confirm' }));
    expect(cardIds()).toEqual(['a', 'b']);
    expect(answerOf('a')).toHaveFocus();
    expect(answerOf('a')).toHaveValue('Blu');
  });

  it('takes the first read of each visit for itself', async () => {
    const inbox = scriptedInbox();
    const { rerender } = renderWithProviders(<Detail timeline={EMPTY_TIMELINE} />, {
      client: inbox.client,
    });
    await settle();
    await settle(() => {
      rerender(<p>Elsewhere</p>);
    });
    let answer: () => void = () => undefined;
    inbox.list.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve(page([question('a')]));
          };
        }),
    );
    await settle(() => {
      rerender(<Detail timeline={log(asked('a'))} />);
    });
    await userEvent.click(screen.getByLabelText('Message'));
    await settle(() => {
      answer();
    });
    expect(cardIds()).toEqual(['a']);
    expect(screen.getByLabelText('Message')).toHaveFocus();
  });

  it('is left alone by a card that comes back with its frame', async () => {
    const inbox = scriptedInbox(question('a'));
    await open(inbox, log(asked('a')));
    await settle();
    await userEvent.click(screen.getByLabelText('Message'));
    inbox.hold();
    await inbox.drop();
    await settle();
    expect(cards()).toHaveLength(0);
    inbox.hold(question('a'));
    await inbox.drop();
    await settle();
    expect(cardIds()).toEqual(['a']);
    expect(screen.getByLabelText('Message')).toHaveFocus();
  });

  it('stays with the cards when the card holding it leaves', async () => {
    const { show } = await open(scriptedInbox(question('a')), log(asked('a')));
    await settle();
    expect(answerOf('a')).toHaveFocus();
    await show(log(asked('a'), withdrawn('a')));
    expect(cards()).toHaveLength(0);
    expect(
      screen.getByText('Agent v1').parentElement?.querySelector('[role="status"]'),
    ).toHaveFocus();
  });

  it('goes to the link of a question answered elsewhere', async () => {
    const link = question('a', {
      answer_format: 'external',
      format_payload: { url: 'https://example.com/allow' },
    });
    await open(scriptedInbox(link), log(asked('a')));
    await settle();
    expect(screen.getByRole('link', { name: /example\.com/ })).toHaveFocus();
  });

  it('passes over what only copies the payload of a structured question', async () => {
    await open(
      scriptedInbox(question('a', { payload: { colour: 'blue' }, answer_format: 'confirm' })),
      log(asked('a')),
    );
    await settle();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
  });

  it('goes to the answering control past a link shown with the question', async () => {
    const media = [
      {
        malformed: false as const,
        value: {
          kind: 'link' as const,
          url: 'https://example.com/plan',
          caption: 'The plan',
          filename: null,
          converted: null,
        },
      },
    ];
    const link = {
      answer_format: 'external' as const,
      format_payload: { url: 'https://example.com/allow' },
    };
    const inbox = scriptedInbox(question('a', { media }), question('b', { media, ...link }));
    const { show } = await open(inbox);
    await settle();
    await show(log(asked('a')));
    expect(answerOf('a')).toHaveFocus();
    await show(log(asked('a'), asked('b')));
    expect(within(cardOf('b')).getByRole('link', { name: /allow/ })).toHaveFocus();
  });

  it('stays where it is when the card holds no control', async () => {
    const awaited = question('a', {
      answer_format: 'external',
      format_payload: { url: 'https://example.com/allow' },
      server_verified: true,
    });
    await open(scriptedInbox(awaited), log(asked('a')));
    screen.getByRole('heading').focus();
    await settle();
    expect(cards()).toHaveLength(1);
    expect(screen.getByRole('heading')).toHaveFocus();
  });
});

describe('a card that stood before the history replays', () => {
  const timeline = log(asked('a'), asked('b'));
  const replayed = replayedTimeline(timeline);

  /** The detail replaying its history, with an answer half typed on the card of `b`. */
  async function replaying(client: Parameters<typeof open>[2] = {}) {
    const inbox = scriptedInbox(question('a'), question('b'));
    const { show } = await open(inbox, timeline, client);
    await settle();
    await userEvent.type(answerOf('b'), 'Blu');
    const field = answerOf('b');
    await show(replayed);
    return { inbox, show, field };
  }

  it('keeps its draft and its focus while the replay passes its question', async () => {
    const { show, field } = await replaying();
    expect(cardIds()).toEqual(['a', 'b']);
    expect(field).toHaveFocus();
    await show(foldSessionEvents(replayed, [asked('a')]));
    expect(cardIds()).toEqual(['a', 'b']);
    await show(foldSessionEvents(replayed, [asked('a'), asked('b')]));
    expect(cardIds()).toEqual(['a', 'b']);
    expect(answerOf('b')).toBe(field);
    expect(field).toHaveValue('Blu');
    expect(field).toHaveFocus();
  });

  it.each([
    ['answered', answered('b')],
    ['withdrawn', withdrawn('b')],
    ['expired', expired('b')],
  ])('leaves when the replay passes its question %s', async (_ending, ending) => {
    const { show } = await replaying();
    await show(foldSessionEvents(replayed, [asked('a'), asked('b')]));
    expect(cardIds()).toEqual(['a', 'b']);
    await show(foldSessionEvents(replayed, [asked('a'), asked('b'), ending]));
    expect(cardIds()).toEqual(['a']);
  });

  it('leaves at its ending where the log holds its question no more', async () => {
    const { show } = await replaying();
    await show(foldSessionEvents(replayed, [answered('b')]));
    expect(cardIds()).toEqual(['a']);
  });

  it('leaves when the inbox holds its question no more', async () => {
    const { inbox } = await replaying();
    await inbox.emit('interaction.removed', { interaction_id: 'b', group_id: 'g-b' });
    expect(cardIds()).toEqual(['a']);
  });

  it('sends an answer given before the replay reached its question', async () => {
    const answerInteraction = vi.fn().mockResolvedValue(undefined);
    await replaying({ answerInteraction });
    await userEvent.type(answerOf('b'), 'e');
    await userEvent.click(within(cardOf('b')).getByRole('button', { name: 'Submit' }));
    expect(answerInteraction).toHaveBeenCalledExactlyOnceWith('b', { answer: 'Blue' });
  });
});
