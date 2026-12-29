/**
 * The route form's `reply_texts` group: the route's own words for the platform's fixed
 * participant replies, one text per language, read from the contract's published
 * `ReplyTexts` document, and the mappers between the form's sub-value and the wire catalogue.
 */
import type { ConversationRouteCreate, ConversationRouteView } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';

import { documentConstraints, LOCALIZED_REPLY_TEXT, REPLY_TEXTS } from './route-document';

/** One `reply_texts` member: the platform's fixed reply it words, and when that reply is sent. */
interface ReplyTextMember {
  readonly name: keyof typeof REPLY_TEXTS.properties;
  readonly title: string;
  readonly description: string;
}

/** The `reply_texts` members, in the order the form draws them. */
export const REPLY_TEXT_MEMBERS: readonly ReplyTextMember[] = [
  {
    name: 'error',
    title: 'Failed turn',
    description:
      'Sent when a turn the participant sent fails and the target gave no reply of its own.',
  },
  {
    name: 'unavailable',
    title: 'Unavailable',
    description:
      "Sent when a message is refused for the state of its session, of its route or of its route's key, or when a session took it and later dropped it.",
  },
  {
    name: 'slow_down',
    title: 'Slow down',
    description: 'Sent when an address is over the turn rate.',
  },
  {
    name: 'pairing_code',
    title: 'Pairing code',
    description:
      'The /link reply carrying a fresh code. It must contain {pairing_code} (the code) and may contain {expires_at} (when the code expires).',
  },
  {
    name: 'pairing_code_invalid',
    title: 'Pairing code refused',
    description: 'Sent when a pairing code is refused.',
  },
  {
    name: 'pairing_code_own_conversation',
    title: 'Own code',
    description: 'Sent when a pairing code is sent back in the conversation it was minted for.',
  },
  {
    name: 'pairing_linked',
    title: 'Linked',
    description: 'Sent when a pairing code is redeemed and the two addresses are linked.',
  },
  {
    name: 'pairing_unlinked',
    title: 'Unlinked',
    description: 'Sent when /unlink detaches the address.',
  },
  {
    name: 'pairing_not_linked',
    title: 'Not linked',
    description: 'Sent when /unlink comes from an address linked to nothing.',
  },
  {
    name: 'pairing_link_unavailable',
    title: 'Link unavailable',
    description:
      'Sent when a pairing code is redeemed while a person it would link is being erased.',
  },
  {
    name: 'pairing_unlink_unavailable',
    title: 'Unlink unavailable',
    description: 'Sent when /unlink comes while the person is being erased.',
  },
  {
    name: 'rejected_unsupported_type',
    title: 'Unsupported message',
    description: 'Sent for an inbound message the channel cannot carry.',
  },
  {
    name: 'rejected_too_large',
    title: 'File too large',
    description: 'Sent for an inbound file over the size cap.',
  },
  {
    name: 'rejected_could_not_receive',
    title: 'File not received',
    description: 'Sent for an inbound file the channel could not fetch.',
  },
  {
    name: 'rejected_unreadable',
    title: 'Unreadable message',
    description: 'Sent for an inbound message the channel could not read.',
  },
  {
    name: 'rejected_choice_unavailable',
    title: 'Choice unavailable',
    description: 'Sent for a tap on a choice the channel can no longer read.',
  },
];

/** A reply-text member name. */
type ReplyTextName = ReplyTextMember['name'];

/** The form's `reply_texts` sub-value: each member's texts, keyed by language tag. */
export type ReplyTextsValue = Partial<Record<ReplyTextName, Readonly<Record<string, string>>>>;

/**
 * The `reply_texts` property — the route's own words for the platform's fixed participant
 * replies. A nested plain object, every member an optional map of language tag to text: a
 * member with no text is the built-in English reply, and a catalogue with nothing set is
 * sent as no catalogue.
 */
export function replyTextsProperty(): JsonSchema {
  const text: JsonSchema = {
    ...documentConstraints(LOCALIZED_REPLY_TEXT.additionalProperties),
    title: 'Text',
    control: 'textarea',
  };
  return {
    title: 'Reply texts',
    type: 'object',
    description:
      "Texts per language, keyed by BCP 47 tag. A participant reads the text of their language, else the route's language, else the built-in English.",
    properties: Object.fromEntries(
      REPLY_TEXT_MEMBERS.map((member) => [
        member.name,
        {
          type: 'object',
          propertyNames: { examples: ['de'] },
          additionalProperties: text,
          title: member.title,
          description: member.description,
        },
      ]),
    ),
  };
}

/** Every member of the wire's catalogue, drawn by the form or not. */
const REPLY_TEXT_NAMES = Object.keys(REPLY_TEXTS.properties) as ReplyTextName[];

/**
 * The reply-text sub-value prefilled from a stored catalogue: its set members only, the
 * ones the form does not draw among them — the upsert replaces the whole row, so carrying
 * them through keeps one set elsewhere.
 */
export function replyTextsValue(
  stored: NonNullable<ConversationRouteView['reply_texts']>,
): ReplyTextsValue {
  const value: ReplyTextsValue = {};
  for (const name of REPLY_TEXT_NAMES) {
    const texts = stored[name];
    if (texts !== null) value[name] = texts;
  }
  return value;
}

/**
 * The reply-text catalogue body: each member holding a text, a member the form does not
 * draw carried through unchanged (the upsert replaces the whole row), or `null` when none
 * does (the contract refuses an empty member and an empty catalogue, and no catalogue sends
 * every built-in reply).
 */
export function replyTextsBody(value: ReplyTextsValue): ConversationRouteCreate['reply_texts'] {
  const body: NonNullable<ConversationRouteCreate['reply_texts']> = {};
  for (const name of REPLY_TEXT_NAMES) {
    const texts = value[name];
    if (texts !== undefined && Object.keys(texts).length > 0) body[name] = texts;
  }
  return Object.keys(body).length > 0 ? body : null;
}
