/** Interaction question, answer and media schemas. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';
import * as served from '../generated/served-schemas';

export const answerFormat = openapi.answerFormat;
export type AnswerFormat = z.infer<typeof answerFormat>;

/** The kind of a display-only media item: an image, a link, or a document, video or audio file. */
export const mediaKind = openapi.mediaKind;
export type MediaKind = z.infer<typeof mediaKind>;

/**
 * One block of a question, parsed on its own: its value, or why it did not parse
 * (`<path>: <message>` of the first failure). One bad block leaves the rest of the question,
 * and the page it is on, readable.
 */
export type ParsedBlock<T> =
  | { readonly malformed: false; readonly value: T }
  | { readonly malformed: true; readonly reason: string };

function parseBlock<S extends z.ZodType>(schema: S, raw: unknown): ParsedBlock<z.output<S>> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { malformed: false, value: parsed.data };
  return { malformed: true, reason: parsed.error.issues.slice(0, 1).map(issueText).join('') };
}

/** A failure of the block itself has no path to name. */
function issueText({ path, message }: z.core.$ZodIssue): string {
  return path.length === 0 ? message : `${z.core.toDotPath(path)}: ${message}`;
}

/** {@link parseBlock} for a block a question may carry none of: `null` where it has none. */
function parseOptionalBlock<S extends z.ZodType>(
  schema: S,
  raw: unknown,
): ParsedBlock<z.output<S>> | null {
  return raw === undefined || raw === null ? null : parseBlock(schema, raw);
}

/**
 * One item of a question's display-only media. The renderer resolves `url` (the image src
 * scheme gate and the link neutralization are enforced there); `caption` and `filename`
 * are `null` when absent.
 */
export const interactionMediaItem = openapi.mediaItem;
export type InteractionMediaItem = z.infer<typeof interactionMediaItem>;

/** The kind of an inbound attachment carried on a transcript record. */
export const attachmentMediaKind = openapi.mediaKind;
export type AttachmentMediaKind = z.infer<typeof attachmentMediaKind>;

/**
 * One inbound attachment a participant sent, projected onto a transcript record's
 * `inbound_attachments`. `url` is the served-media reference the renderer resolves to the
 * API origin (the same served-url discipline the ask-media renderer uses); the image src
 * scheme gate and the per-item load-failure notice are enforced there. `filename` is
 * meaningful only for a `document`; the renderer shows it as the download label.
 */
export const attachmentMediaItem = openapi.mediaItem;
export type AttachmentMediaItem = z.infer<typeof attachmentMediaItem>;

/**
 * One per-send choice for a `form` property whose schema is a string (or array of
 * strings). `value` is what the answer carries; `label` (absent OR null both parse
 * to no label) is the human text shown in its place; `description` (absent OR null
 * both parse to none) is the option's second line of supporting text. A send may
 * replace a property's `enum` this way for one ask without republishing the form.
 * A malformed entry makes the question's `data` block malformed.
 */
export const formOption = openapi.formOption;
export type FormOption = z.infer<typeof formOption>;

/**
 * Per-send `form` data: `values` prefills top-level properties (keyed by property
 * name), `options` supplies per-send choice lists (keyed by property name). Both
 * default to empty.
 */
export const formData = openapi.formData;
export type FormData = z.infer<typeof formData>;

/** The kind of an ordered display block a page may carry among its input fields. */
export const displayBlockKind = openapi.displayBlock.shape.kind;
export type DisplayBlockKind = z.infer<typeof displayBlockKind>;

/**
 * One ordered, display-only block on a form page (never an input): a `heading` or
 * `body` text block, or an `image`. `text` carries a heading/body's words; `src`/`alt`
 * carry an image's source and alt text. An optional `slot` names a data key whose value
 * a heading/body block shows in place of static `text` — filled by a reaction's `display`
 * update while the form is open (so a computed total is a display slot, not a special
 * case). An image block's slot value is the image source in place of `src`, and `null` or `""` leaves the block its alt text.
 * Every text field defaults to `null` (absent OR explicit `null` both parse
 * to `null`) so a block that omits a key — or sends an explicit `null` — is not a
 * whole-page parse failure. A malformed block makes the question's `pages` malformed.
 */
export const displayBlock = openapi.displayBlock;
export type DisplayBlock = z.infer<typeof displayBlock>;

/** A page's role: an ordinary `input` page (default) or a terminal `review` summary. */
export const formPageKind = openapi.formPage.shape.kind.unwrap();
export type FormPageKind = z.infer<typeof formPageKind>;

/**
 * One page of a stepped `form`: a `title` and `elements`, the page's one ordered list of
 * field elements (`{kind: 'field', name}`, a top-level property it collects) and display
 * blocks. A form's `pages` is the ordered list of these; absent = one page.
 *
 * `kind` marks a `review` page — a terminal summary step that shows the readback of
 * entered values and the confirm/submit footer and carries no field elements; it defaults
 * to `input`. `button_label` is the text of the page's primary button — the one that
 * advances from an input page, or submits from the last — in the sender's words and the
 * end-user's language; absent (`null`), the surface shows its own generic word
 * ("Next"/"Submit"/"Confirm").
 */
export const formPage = openapi.formPage;
export type FormPage = z.infer<typeof formPage>;

/** The `form` pages list, parsed as a whole. */
export const formPages = z.array(formPage);
export type FormPages = z.infer<typeof formPages>;

// The one catalogue of a send's platform-drawn texts (its `wording`): a
// question's or a notification's buttons, headings, input hints, message lines,
// answer-page sentences, refusal sentences, settled-card badges and screen-reader labels,
// grouped into six chapters. Every leaf is the sender's own words in the end-user's
// language; absent (or `null`), the surface shows its own generic word. Mirrors the
// skeleton's `Wording` model member-for-member. The Studio inbox draws only the subset of
// members it has a control for; the rest parse and are ignored.

/**
 * One form field's platform-drawn words (`wording.form.fields[name]`): `choice_label` is
 * the placeholder of the field's picker (its empty-state prompt); `invalid` is the
 * sentence shown when the field's value does not have its declared shape (never for a
 * missing required value: that is `required`); `required` is the sentence shown when the
 * field's required value is missing (at the field or anywhere inside it); `true_label` /
 * `false_label` are a boolean field's words for its two values; `length_hint` is the hint
 * under a text control with a maximum length (its `{max}` token is the maximum);
 * `add_item` / `remove_item` / `item_label` / `no_items` are a free-text list field's add
 * button, each item's remove button, each item's label (its `{n}` token is the item's
 * number) and its empty-list line. The inbox reads `choice_label`, `invalid`, `required`,
 * the boolean words (in the readback) and the list words; `length_hint` parses unused.
 */
export const fieldWording = z.object({
  choice_label: z.string().nullish(),
  invalid: z.string().nullish(),
  required: z.string().nullish(),
  true_label: z.string().nullish(),
  false_label: z.string().nullish(),
  length_hint: z.string().nullish(),
  add_item: z.string().nullish(),
  remove_item: z.string().nullish(),
  item_label: z.string().nullish(),
  no_items: z.string().nullish(),
});
export type FieldWording = z.infer<typeof fieldWording>;

/**
 * A form's platform-drawn chrome (`wording.form`): `title` heads the form surface;
 * `open`/`cancel` label the buttons that open and close it; `back` the button that returns
 * to the previous step; `submit` the terminal button of a form with no pages;
 * `review_empty` the review step's line before anything is filled; `error_line` the one
 * line shown above a refused form in place of a per-field summary; `update_failed` the
 * sentence shown when the form could not update (its optional `{reason}` token is the
 * reaction door's reason); `step_progress` a stepped form's progress line (its `{step}` and
 * `{steps}` tokens are the current step's number and the step count); `fields` carries
 * per-field words keyed by property name. The inbox draws the form inline, so it reads
 * `back`, `submit`, `update_failed`, `step_progress` and `fields`; `title`/`open`/`cancel`/
 * `review_empty`/`error_line` parse unused (the inbox shows each error at its field).
 */
export const formWording = z.object({
  title: z.string().nullish(),
  open: z.string().nullish(),
  cancel: z.string().nullish(),
  back: z.string().nullish(),
  submit: z.string().nullish(),
  review_empty: z.string().nullish(),
  error_line: z.string().nullish(),
  update_failed: z.string().nullish(),
  step_progress: z.string().nullish(),
  fields: z.record(z.string(), fieldWording).nullish(),
});
export type FormWording = z.infer<typeof formWording>;

/**
 * A choice list's platform-drawn words (`wording.choice`): `label` is the word on the
 * control that presents the list, `reply_hint` the line under a numbered-text list, and
 * `group_label` the accessible name of a flat group of option buttons. The inbox reads
 * `label` (the select field's label and picker placeholder); the rest parse unused.
 */
export const choiceWording = z.object({
  label: z.string().nullish(),
  reply_hint: z.string().nullish(),
  group_label: z.string().nullish(),
});
export type ChoiceWording = z.infer<typeof choiceWording>;

/**
 * A non-form question's answer controls and refusal sentences (`wording.answer`): `open`
 * labels the control that opens a `confirm`/`external` question's answer page, `confirm`
 * its affirmative control, `decline` its negative control, `submit` the button that sends a
 * typed or picked answer, `reply_hint` the hint in an empty reply input. `rejected` /
 * `rejected_final` are the sentences the end user reads when an answer is refused; the
 * inbox draws neither (web-only). The inbox reads `open`, `confirm`, `decline`, `submit`
 * and `reply_hint` where it draws the matching control.
 */
export const answerWording = z.object({
  open: z.string().nullish(),
  confirm: z.string().nullish(),
  decline: z.string().nullish(),
  submit: z.string().nullish(),
  reply_hint: z.string().nullish(),
  rejected: z.string().nullish(),
  rejected_final: z.string().nullish(),
});
export type AnswerWording = z.infer<typeof answerWording>;

/**
 * The lines of a delivery message (`wording.lines`): `answer_link` carries the tappable
 * answer link, `deadline` names the deadline, `reply` tells the end user how to reply, and
 * `options` lists the choices. Drawn by the chat channels; the inbox draws none of them.
 */
export const lineWording = z.object({
  answer_link: z.string().nullish(),
  deadline: z.string().nullish(),
  reply: z.string().nullish(),
  options: z.string().nullish(),
});
export type LineWording = z.infer<typeof lineWording>;

/** The heading and sentence of one platform-drawn answer page (`wording.answer_page.*`). */
export const pageCopy = z.object({
  heading: z.string().nullish(),
  text: z.string().nullish(),
});
export type PageCopy = z.infer<typeof pageCopy>;

/**
 * The form page's own sentences (`wording.answer_page.form`): `failed` when a send did not
 * land, `network_error` when the browser could not reach the server, `choose_one` for an
 * empty required multi-choice, and `date_unavailable` for a blocked date. Drawn by the callback form page; the inbox draws
 * none of them.
 */
export const formPageWording = z.object({
  failed: z.string().nullish(),
  network_error: z.string().nullish(),
  choose_one: z.string().nullish(),
  date_unavailable: z.string().nullish(),
});
export type FormPageWording = z.infer<typeof formPageWording>;

/**
 * The pages a question's link opens (`wording.answer_page`): `confirm` the confirm page's
 * copy, `done` the already-answered page's, `awaiting` the reply-on-the-channel page's,
 * `submitted` the form page's post-submit copy, and `form` the form page's own
 * validation/error sentences. Drawn by the callback pages; the inbox draws none of them.
 */
export const answerPageWording = z.object({
  confirm: pageCopy.nullish(),
  done: pageCopy.nullish(),
  awaiting: pageCopy.nullish(),
  submitted: pageCopy.nullish(),
  form: formPageWording.nullish(),
});
export type AnswerPageWording = z.infer<typeof answerPageWording>;

/**
 * A live question card's countdown words (`wording.status.countdown`): `seconds_left` the
 * visible plural line, `one_second_left` the visible singular, and `under_minute` /
 * `under_half_minute` / `under_ten_seconds` the spoken lines at the three thresholds. Drawn
 * by the web widget; the inbox draws no countdown.
 */
export const countdownWording = z.object({
  seconds_left: z.string().nullish(),
  one_second_left: z.string().nullish(),
  under_minute: z.string().nullish(),
  under_half_minute: z.string().nullish(),
  under_ten_seconds: z.string().nullish(),
});
export type CountdownWording = z.infer<typeof countdownWording>;

/**
 * In-flight and settled status copy (`wording.status`): `sending` the screen-reader label
 * while a send is in flight, `answered` / `expired` / `closed` the badges once a question
 * settles, `sent` the badge after an ask-less form is submitted, `unavailable` the line
 * when a form's door no longer resolves, and `countdown` the live-countdown words. Drawn by
 * the web widget; the inbox draws none of them.
 */
export const statusWording = z.object({
  sending: z.string().nullish(),
  answered: z.string().nullish(),
  expired: z.string().nullish(),
  closed: z.string().nullish(),
  sent: z.string().nullish(),
  unavailable: z.string().nullish(),
  countdown: countdownWording.nullish(),
});
export type StatusWording = z.infer<typeof statusWording>;

/**
 * The one catalogue of a send's platform-drawn texts (its `wording`), grouped
 * by what each word decorates: the form (`form`), the choice list (`choice`), a question's
 * answer controls and refusal sentences (`answer`), the lines of the delivery message
 * (`lines`), the pages a question's link opens (`answer_page`), and in-flight and settled
 * status (`status`). A page's primary button is the one text not here — it is on the page
 * (`pages[].button_label`). Every leaf is the sender's own words in the end-user's
 * language; absent (or `null`), the surface shows its own word.
 */
export const wording = z.object({
  form: formWording.nullish(),
  choice: choiceWording.nullish(),
  answer: answerWording.nullish(),
  lines: lineWording.nullish(),
  answer_page: answerPageWording.nullish(),
  status: statusWording.nullish(),
});
export type Wording = z.infer<typeof wording>;

// The form reactions and the form update are hand-written: the spec carries them inside an
// open `format_payload` and an open reaction `update`.

/**
 * When a `form` reacts while it is open (its `reactions`): the plain,
 * renderer-readable description of WHEN the form calls its reaction handler. Absent ⇒ a
 * static (non-reacting) form that never calls a handler. `field_changed` names the fields whose
 * change triggers a reaction; `page_advanced` names the pages (by title) whose advance
 * triggers one; `submitted` is true when the submission is checked by a reaction before
 * acceptance; `choices` names the fields whose CHOICE LISTS a reaction may replace while
 * the form is open (for such a field the send-time option list is advisory — the consumer
 * owns membership at the `submitted` event). Every member defaults to empty/false so a
 * partial declaration parses.
 */
export const formReactions = z.object({
  field_changed: z.array(z.string()).default([]),
  page_advanced: z.array(z.string()).default([]),
  submitted: z.boolean().default(false),
  choices: z.array(z.string()).default([]),
});
export type FormReactions = z.infer<typeof formReactions>;

/**
 * The form update a reaction door returns (`POST /api/interactions/{id}/react`, its
 * `update`): the same kind of data a form is sent with, applied to the open form. `values`
 * sets field values, and a `null` value clears its field; `options` replaces the per-send
 * choice list of option-bearing fields; `errors` shows per-field messages (keyed by field name); `display` fills display slots
 * (keyed by slot name) — a computed total among them. A slot value is a text, a number,
 * true/false or `null` (the slot unfilled); an object or a list makes the whole update
 * malformed. Every member defaults to empty, so a reaction that touches only one of them
 * returns only that one. The door response is safeParsed, so a malformed update surfaces
 * loudly rather than applying a half-understood change.
 */
export const formUpdate = z.object({
  values: z.record(z.string(), z.unknown()).default({}),
  options: z.record(z.string(), z.array(formOption)).default({}),
  errors: z.record(z.string(), z.string()).default({}),
  display: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .default({}),
});
export type FormUpdate = z.infer<typeof formUpdate>;

/**
 * The event a reaction round-trip reports to the door (the contract's `FormReactionEvent`
 * document): `kind` is which of the three declared events fired, `field` names the changed
 * field for a `field_changed` event, and `page` names the advanced-from page (by title) for a
 * `page_advanced` event. A `submitted` event carries neither. The body also carries the
 * partial `values` filled so far (see {@link interactionsClient}'s `reactInteraction`).
 */
export const reactionEvent = served.formReactionEvent;
export type ReactionEvent = z.infer<typeof reactionEvent>;
export type ReactionEventKind = ReactionEvent['kind'];

/** The reaction door's reply: the interaction id and the form `update` to apply. */
export const interactionReaction = openapi.interactionReactionResult.extend({ update: formUpdate });
export type InteractionReaction = z.infer<typeof interactionReaction>;

/**
 * One question, as the paged read and the live `interaction.add` event carry it. The payload's
 * `wording` and a form's `data`, `pages` and `reactions` are typed members, taken out of
 * `format_payload`; `media` holds one parsed result per item. `format_payload` keeps what is
 * the answer format's own (a select's options, a form's schema, an external question's url)
 * and is `{}` for a format that carries none.
 */
export const interaction = openapi.interactionFrame
  .extend({
    // Hand-written: the spec carries the payload as an open value and the media as a list
    // that one bad item would refuse whole.
    format_payload: z.record(z.string(), z.unknown()).nullish(),
    media: z
      .array(z.unknown().transform((item) => parseBlock(interactionMediaItem, item)))
      .nullable()
      .default(null),
  })
  .transform(({ format_payload, ...frame }) => {
    const { wording: words, data, pages, reactions, ...own } = format_payload ?? {};
    return {
      ...frame,
      format_payload: own,
      wording: parseOptionalBlock(wording, words),
      data: parseOptionalBlock(formData, data),
      pages: parseOptionalBlock(formPages, pages),
      reactions: parseOptionalBlock(formReactions, reactions),
    };
  });
export type Interaction = z.infer<typeof interaction>;

/**
 * The answer door's body: a value taken as given, or a person's typed text the server reads
 * by the question's own schema. Hand-written: the spec does not say exactly one is sent.
 */
export type InteractionAnswerBody =
  | { readonly answer: unknown; readonly answer_text?: never }
  | { readonly answer_text: string; readonly answer?: never };

/** The answer door's response — the blocked caller was woken. */
export const interactionAnswered = openapi.interactionActionResult;
export type InteractionAnswered = z.infer<typeof interactionAnswered>;

/**
 * The cancel door's response — a pending ask was WITHDRAWN without an answer (the
 * asking run does not resume). `status` is `"cancelled"`; the shape mirrors the
 * answer door's terminal reply, but the door is distinct so it carries its own
 * schema.
 */
export const interactionCancelled = openapi.interactionActionResult;
export type InteractionCancelled = z.infer<typeof interactionCancelled>;

/**
 * A page of pending interactions from `GET /api/interactions?cursor=&page_size=`. Each
 * item is the same record the stream's `interaction.add` frame carries. The pending
 * set is the paged base the tail-only stream applies live deltas over.
 */
export const interactionsPage = openapi.interactionWindow.extend({ items: z.array(interaction) });
export type InteractionsPage = z.infer<typeof interactionsPage>;
