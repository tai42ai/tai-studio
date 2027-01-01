/**
 * The route form's `reply_texts` group: the route's own texts for the replies a person reads that
 * neither the agent nor the target wrote, by reply code and language. Which codes there are, and
 * what each says built in, is the server's answer for the picked door (`useReplyCodes`).
 */
import type {
  ConversationReplyCodes,
  ConversationRouteCreate,
  LocalizedReplyText,
  ReplyTextDeclaration,
  ReplyTexts,
} from '@tai42/api-client';
import { type JsonSchema, type SchemaFormErrors, validateAgainstSchema } from '@tai42/studio-sdk';

import { documentConstraints, PLURAL_FORMS_TEXT } from './route-document';

/** The bounds of one text, whole or one plural form. */
export const REPLY_TEXT = documentConstraints(PLURAL_FORMS_TEXT);

/** The form path of the group; a code, a language tag and a plural form follow it. */
const GROUP_PATH = 'reply_texts';

const TEXT_REFUSED = `Enter the reply text (up to ${PLURAL_FORMS_TEXT.maxLength.toLocaleString('en-US')} characters).`;

/** The CLDR plural categories, `other` first: the one a text always has. */
const PLURAL_FORMS = ['other', 'zero', 'one', 'two', 'few', 'many'];

/** The built-in text of a reply, `other` standing for a plural form it leaves out. */
export function builtInText({ default: text }: ReplyTextDeclaration, form = 'other'): string {
  return typeof text === 'string' ? text : (text[form] ?? text.other ?? '');
}

/** The plural forms `language` counts in, `other` first; `other` alone until it is a language tag. */
export function pluralFormsOf(language: string): readonly string[] {
  try {
    if (Intl.PluralRules.supportedLocalesOf(language).length === 0) return PLURAL_FORMS;
  } catch {
    return ['other'];
  }
  const counted = new Set<string>(
    new Intl.PluralRules(language).resolvedOptions().pluralCategories,
  );
  return PLURAL_FORMS.filter((form) => form === 'other' || counted.has(form));
}

const marks = (tokens: readonly string[]): string =>
  tokens.map((token) => `{${token}}`).join(' and ');

/** The line under a reply's title: its code, and the marks a text of it must and may carry. */
function replyHint({ code, tokens, required_tokens }: ReplyTextDeclaration): string {
  const optional = tokens.filter((token) => !required_tokens.includes(token));
  return [
    `Code: ${code}.`,
    ...(required_tokens.length > 0 ? [`A text must carry ${marks(required_tokens)}.`] : []),
    ...(optional.length > 0 ? [`A text may carry ${marks(optional)}.`] : []),
  ].join(' ');
}

/** The schema of `codes`: each a map of language tag to text, under its declaration's words. */
export function replyTextsSchema(
  codes: readonly string[],
  declared: ReadonlyMap<string, ReplyTextDeclaration>,
): JsonSchema {
  const property = (code: string): JsonSchema => {
    const declaration = declared.get(code);
    return {
      type: 'object',
      propertyNames: { examples: ['de'] },
      additionalProperties: REPLY_TEXT,
      title: declaration?.description ?? code,
      ...(declaration === undefined ? {} : { description: replyHint(declaration) }),
    };
  };
  return {
    type: 'object',
    properties: Object.fromEntries(codes.map((code) => [code, property(code)])),
  };
}

/** Whether a reply takes plural forms: its declaration counts, or, with none, a text of it does. */
export function countsSomething(
  declaration: ReplyTextDeclaration | undefined,
  texts: LocalizedReplyText,
): boolean {
  return declaration === undefined
    ? Object.values(texts).some((text) => typeof text !== 'string')
    : declaration.plural_token !== null;
}

/** The codes a form value words, split by who declares them for the picked door. */
export interface HeldCodes {
  readonly platform: readonly string[];
  readonly channel: readonly string[];
  /** Codes in neither list: with the door's codes known, those still worded it does not admit. */
  readonly other: readonly string[];
}

export function splitHeldCodes(
  value: ReplyTexts,
  codes: ConversationReplyCodes | undefined,
): HeldCodes {
  const held = Object.keys(value);
  const named = (list: readonly ReplyTextDeclaration[] = []): string[] =>
    held.filter((code) => list.some((declaration) => declaration.code === code));
  const platform = named(codes?.platform);
  const channel = named(codes?.channel);
  return {
    platform,
    channel,
    other: held.filter(
      (code) =>
        !platform.includes(code) &&
        !channel.includes(code) &&
        (codes === undefined || Object.keys(value[code] ?? {}).length > 0),
    ),
  };
}

/** The errors of every text out of its bounds, a blank one included, each at its own input. */
export function replyTextErrors(value: ReplyTexts): SchemaFormErrors {
  const errors: Record<string, string> = {};
  const check = (path: string, text: string): void => {
    if (Object.keys(validateAgainstSchema(REPLY_TEXT, text)).length > 0)
      errors[path] = TEXT_REFUSED;
  };
  for (const [code, texts] of Object.entries(value)) {
    for (const [language, text] of Object.entries(texts)) {
      const path = `${GROUP_PATH}.${code}.${language}`;
      if (typeof text === 'string') check(path, text);
      else for (const [form, words] of Object.entries(text)) check(`${path}.${form}`, words);
    }
  }
  return errors;
}

/** The group's own errors out of the whole form's, by their path inside the group. */
export function groupErrors(errors: SchemaFormErrors | undefined): SchemaFormErrors {
  const prefix = `${GROUP_PATH}.`;
  return Object.fromEntries(
    Object.entries(errors ?? {})
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, message]) => [path.slice(prefix.length), message]),
  );
}

/** The form path of a reply. */
export function replyPath(code: string): string {
  return `${GROUP_PATH}.${code}`;
}

/** The form path of the reply a refused save's message names, or `null` where it names none. */
export function refusedReplyPath(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const code = /\breply_texts\.([a-z][a-z0-9_]*)/.exec(error.message)?.[1];
  return code === undefined ? null : replyPath(code);
}

/**
 * The wire's catalogue: the replies holding a text, or `null` when none does (the contract
 * refuses an empty reply and an empty catalogue, and no catalogue reads every built-in text).
 */
export function replyTextsBody(value: ReplyTexts): ConversationRouteCreate['reply_texts'] {
  const worded = Object.entries(value).filter(([, texts]) => Object.keys(texts).length > 0);
  return worded.length > 0 ? Object.fromEntries(worded) : null;
}
