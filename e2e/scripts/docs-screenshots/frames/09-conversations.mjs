/**
 * The Conversations screen: the route and the threads its seed drives through the API door. The
 * other transcripts, the bulk reset and the refused reads are forced.
 *
 * - conversations — the conversation monitor at its deepest level: a seeded route's thread list
 *   beside one thread's transcript, both populated by the real turns the seed drives through
 *   the authed api door.
 * - conversation-inbound-attachments — a transcript whose visitor turn carries typed inbound
 *   attachments (a served image inline, a document download chip), via a forced transcript +
 *   served-media override the live backend never produces.
 * - conversation-inbound-reply-to — a transcript whose visitor turns quote earlier messages: one
 *   quote the thread holds, drawn with its text, and one it does not hold, drawn with the message
 *   id, via a forced transcript the live backend never produces. Captured as the whole transcript
 *   card, which runs past the viewport.
 * - conversation-transcript-sends — a transcript carrying the platform's own sends: a send made
 *   during a turn drawn inside that turn, a sent message and a question asked outside any turn
 *   (the question sensitive, its reply not stored), a platform notice, a failed channel notice
 *   and a send whose outcome is unknown, both open delivery details showing, via forced
 *   transcript records the demo backend never produces. Captured as the whole transcript card,
 *   which runs past the viewport.
 * - conversation-message-react — a visitor message with its React action pressed: the popover open
 *   at the message's foot, its Emoji field empty and Send disabled, via a forced one-turn
 *   transcript on a channel route.
 * - conversation-bulk-reset-{select,confirm,result} — the thread list's bulk reset over a forced
 *   route and its three threads: every row ticked through the header checkbox with the "Reset
 *   selected (3)" action, the confirm dialog naming the count, and the per-item result (two
 *   threads reset, one failed row with its reason and a Retry). The deletes are answered by route
 *   stubs, so no live thread is forgotten.
 * - conversation-route-tool-contract — the route CREATE dialog for the `studio_demo_echo` tool on
 *   the `web` channel door, framing the execution key (the first listed one) and the five
 *   door-contract jq fields.
 * - conversation-route-reply-texts — the CREATE dialog for the `status-digest` agent template
 *   (forced) framing its Reply texts group on the `web` door, with the failed-turn and
 *   pairing-code replies added and worded.
 * - conversation-route-channel-hint — the CREATE dialog's Door group on the `web` channel, with
 *   that channel's identity hint under "Our identity".
 * - conversation-route-no-grant — the CREATE dialog's Target group when `GET /api/agents` answers
 *   403 (forced): the Agent picker's refused note.
 * - conversation-route-key-not-own — the EDIT dialog's Runs as field for a session on a stub
 *   route bound to `svc-other`: the unlisted-key line and the not-your-identity line (the live
 *   session answer with a fixed `user_id`).
 * - conversation-route-own-identity — the CREATE dialog's Runs as field with the session's own
 *   identity picked and an empty key list (forced): the own-identity hint and the empty-list
 *   note.
 * - conversation-route-session-target — the CREATE dialog's Target group on a Session target, one
 *   open session picked from a stubbed session list (forced).
 * - conversation-route-reply-legend — the CREATE dialog's Reply expression on a tool target in
 *   the visual jq editor, its Legend open: what `.` and `$turn` hold.
 * - conversation-config-refresh-failed — the per-target config CREATE dialog on a tool target
 *   after a failed re-read of the tool descriptions and the states catalog (forced 503s): the
 *   dialog's failed-refresh line with its Retry.
 */
/** @import { Locator, Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { placeholderPng } from '../../placeholder-png.mjs';
import { stubAgentTemplates } from '../shared/agent-stubs.mjs';
import { WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { pickFirstExecutionKey, pickRouteOption } from '../shared/form-acts.mjs';
import {
  FRAMED_SESSION_FIELDS,
  FRAMED_SESSION_OWNER,
  FRAMED_SESSION_USER,
  stubSessionFields,
} from '../shared/framed-session.mjs';
import { DOCS_SESSION, DOCS_SESSION_OPTION } from '../shared/open-session.mjs';
import { pageOf, stubGet } from '../shared/route-stubs.mjs';

/** The seeded conversation route and the thread inside it the Conversations shot
 * deep-links to. Both exist only at runtime — the route is created and its threads are
 * opened by real turns after boot — so the seed exports them; an empty one is a variable left
 * unset, which stops a run that holds the frame. */
const CONVERSATION_ROUTE = process.env.STUDIO_CONVERSATION_ROUTE ?? '';
const CONVERSATION_THREAD = process.env.STUDIO_CONVERSATION_THREAD ?? '';

/**
 * A route dialog field's whole block (label, description, control and lines): a single
 * field's label is a `label`, a group's a `span`.
 *
 * @param {Page} page
 * @param {string} label
 * @param {{ group?: boolean }} [options]
 */
function routeDialogField(page, label, { group = false } = {}) {
  return page
    .getByRole('dialog')
    .locator(`.tai-field:has(> ${group ? 'span' : 'label'}:text-is("${label}"))`);
}

/**
 * Open the route CREATE dialog and pick the target kind (`Agent`, `Tool` or `Session`).
 *
 * @param {Page} page
 * @param {string} targetKind
 */
async function openRouteDialog(page, targetKind) {
  await page.getByRole('button', { name: 'Create route' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Route name' }).fill('events');
  await pickRouteOption(page, dialog, 'Target kind', targetKind);
  return dialog;
}

/**
 * Fill the channel door on the demo's `web` channel.
 *
 * @param {Page} page
 * @param {Locator} dialog
 */
async function fillWebDoor(page, dialog) {
  await pickRouteOption(page, dialog, 'Door', 'Channel');
  await pickRouteOption(page, dialog, 'Channel', 'web');
  await dialog.getByRole('textbox', { name: 'Our identity' }).fill('events');
}

// The inbound-attachments transcript is FORCED through a route override: the live demo
// backend mints no byte-backed inbound attachments, so the transcript record, its thread
// and its served-media bitmap are all stubbed to render the attachment states
// deterministically. The record is stamped `minutesAgo` before the capture, so its relative
// time label reads the same on every run.
const ATTACHMENT_TRANSCRIPT_ROUTE = 'assistant-line';

const ATTACHMENT_TRANSCRIPT_THREAD = 'assistant-line-demo';

const ATTACHMENT_TRANSCRIPT_ADDRESS = '+10000000000';

/** The page's deep link to the forced transcript. */
const FORCED_TRANSCRIPT_PATH = `/conversations?route=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_ROUTE)}&thread=${encodeURIComponent(ATTACHMENT_TRANSCRIPT_THREAD)}`;

const ATTACHMENT_IMAGE_URL = `/api/interactions/media/${'b'.repeat(43)}`;

const ATTACHMENT_DOCUMENT_URL = `/api/interactions/media/${'c'.repeat(43)}`;

const ATTACHMENT_PNG = placeholderPng(240, 150);

const ATTACHMENT_TRANSCRIPT_RECORD = {
  message_id: 'm-201',
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
  client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
  caller_principal: null,
  origin: 'client',
  inbound_text: 'here are the files you asked for',
  inbound_attachments: [
    { kind: 'image', url: ATTACHMENT_IMAGE_URL, caption: 'the layout' },
    { kind: 'document', url: ATTACHMENT_DOCUMENT_URL, filename: 'report.pdf' },
  ],
  answer_status: 'answered',
  answer: 'Thanks — received.',
  successor_id: null,
  delivery_status: 'delivered',
  minutesAgo: 8,
};

// The sends transcript is FORCED on the same stubbed thread: the demo backend runs no channel
// that records platform sends, so the turn, the send made during it, the sends made outside any
// turn and their outcomes are stubbed records, oldest first. Each label the frame draws follows
// from its record: only `m-302` carries a `turn_message_id`, so it alone is drawn inside a turn.
// Each record is stamped `minutesAgo` before the capture (like the bulk-reset threads), so the
// transcript's relative time labels read the same on every run.
const SENDS_RECORD_BASE = {
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
  client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
  caller_principal: null,
  inbound_attachments: null,
};

const SEND_RECORD_BASE = {
  ...SENDS_RECORD_BASE,
  origin: 'send',
  inbound_text: '',
  answer_status: null,
  successor_id: null,
  turn_message_id: null,
};

const SENDS_TRANSCRIPT_RECORDS = [
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-301',
    origin: 'client',
    inbound_text: 'is the nightly export done',
    answer_status: 'answered',
    answer: 'Yes — the export finished at 02:10.',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 50,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-302',
    sent_by: 'notify',
    turn_message_id: 'm-301',
    answer: 'Checking the export log now.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 28, provider_message_ids: ['SM-302'] }],
    minutesAgo: 49,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-303',
    sent_by: 'notify',
    answer: 'Your weekly summary is ready.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 29, provider_message_ids: ['SM-303'] }],
    minutesAgo: 40,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-304',
    sent_by: 'ask',
    answer: 'Please reply with the one-time code from your account page.',
    ask: { answer_format: 'text', attempts: 1, interaction_id: 'int-304', sensitive: true },
    ask_reply: {
      answer: null,
      answeredMinutesAgo: 29,
      medium_message_id: 'SM-in-304',
    },
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 59, provider_message_ids: ['SM-304'] }],
    minutesAgo: 30,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-305',
    sent_by: 'notice',
    answer: 'This conversation was linked to your other channel.',
    delivery_status: 'delivered',
    sends: [{ part: 0, chars: 51, provider_message_ids: ['SM-305'] }],
    minutesAgo: 20,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-306',
    sent_by: 'channel',
    answer: 'That form has closed.',
    delivery_status: 'failed',
    attempts: 1,
    error: 'ChannelDeliveryError: the provider refused the recipient',
    minutesAgo: 10,
  },
  {
    ...SEND_RECORD_BASE,
    message_id: 'm-307',
    sent_by: 'notify',
    answer: 'Your export link expires tomorrow.',
    delivery_status: 'outcome_unknown',
    attempts: 1,
    error: 'the send did not answer within 30s; the outcome is unknown',
    minutesAgo: 5,
  },
];

// The reply-to transcript is FORCED on the same stubbed thread, oldest first: an answered turn,
// a turn quoting that answer (held, so its text shows) and a turn quoting a message the thread
// does not hold. Each record is stamped `minutesAgo` before the capture.
const REPLY_TO_ANSWER = 'There are two options: the daily digest or the weekly summary.';

const REPLY_TO_TRANSCRIPT_RECORDS = [
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-401',
    origin: 'client',
    inbound_text: 'which reports can I get',
    answer_status: 'answered',
    answer: REPLY_TO_ANSWER,
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 30,
  },
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-402',
    origin: 'client',
    inbound_text: 'the second one, please',
    inbound_reply_to: { message_id: 'wamid.demo-401', status: 'found', text: REPLY_TO_ANSWER },
    answer_status: 'answered',
    answer: 'Done: the weekly summary is on.',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 20,
  },
  {
    ...SENDS_RECORD_BASE,
    message_id: 'm-403',
    origin: 'client',
    inbound_text: 'and is this one still right?',
    inbound_reply_to: { message_id: 'wamid.demo-117', status: 'not_found', text: null },
    answer_status: 'answered',
    answer: 'I cannot see that earlier message here. Could you send it again?',
    successor_id: null,
    delivery_status: 'delivered',
    minutesAgo: 10,
  },
];

// The react transcript is FORCED on the same stubbed thread: one answered turn, whose visitor
// message carries the action. The record is stamped `minutesAgo` before the capture.
const REACT_TRANSCRIPT_RECORD = {
  ...SENDS_RECORD_BASE,
  message_id: 'm-501',
  origin: 'client',
  inbound_text: 'the new report looks great, thank you',
  answer_status: 'answered',
  answer: 'Glad it helps. The next one is ready on Monday.',
  successor_id: null,
  delivery_status: 'delivered',
  minutesAgo: 6,
};

/** The accessible name the React action of that message and its popover share. */
const REACT_ACTION = `React to message ${REACT_TRANSCRIPT_RECORD.message_id}`;

/**
 * A forced transcript record, its instants given as the minutes before the capture.
 *
 * @typedef {object} ForcedRecord
 * @property {number} minutesAgo
 * @property {string} delivery_status
 * @property {{ answer: null, answeredMinutesAgo: number, medium_message_id: string }} [ask_reply]
 */

/**
 * `records` with each `minutesAgo` turned into the instants it stands for, against now.
 *
 * @param {ForcedRecord[]} records
 */
function stampedRecords(records) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return records.map(({ minutesAgo, ask_reply: askReply, ...record }) => {
    const at = nowSeconds - minutesAgo * 60;
    const stamped = { ...record, created_at: at, updated_at: at };
    if (!askReply) return stamped;
    const { answeredMinutesAgo, ...reply } = askReply;
    const answeredAt = new Date((nowSeconds - answeredMinutesAgo * 60) * 1000);
    return { ...stamped, ask_reply: { ...reply, answered_at: answeredAt.toISOString() } };
  });
}

/**
 * Open the delivery detail of the transcript exchange whose text includes `text`.
 *
 * @param {Page} page
 * @param {string} text
 */
async function openDeliveryDetail(page, text) {
  await page
    .getByTestId('conversation-exchange')
    .filter({ hasText: text })
    .getByTestId('exchange-owner-detail')
    .locator('summary')
    .click();
}

/**
 * Answer every later `GET` on `pathnames` with a 503 carrying `message`, then re-read every
 * stale read on the page as its return to the foreground does: a read already on screen
 * keeps its data and its re-read fails.
 *
 * @param {Page} page
 * @param {string[]} pathnames
 * @param {string} message
 */
async function failRereads(page, pathnames, message) {
  await page.route(
    (url) => pathnames.includes(url.pathname),
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ status: 503, json: { error: message } });
    },
  );
  await page.evaluate(() => {
    globalThis.dispatchEvent(new globalThis.Event('visibilitychange'));
  });
}

/** The forced channel route the stubbed conversation frames list. The live seeded routes'
 * threads are stamped when the seed drives their turns, so a frame that needs fixed threads
 * or records serves this route and its reads instead. */
const STUB_CHANNEL_ROUTE = {
  route_name: ATTACHMENT_TRANSCRIPT_ROUTE,
  door: 'channel:whatsapp',
  owner: 'studio-docs',
  target_kind: 'agent',
  target_name: 'assistant',
  start_expr: null,
  reply_expr: null,
  runs_as: 'studio-docs',
  runs_as_fingerprint: 'fp-docs',
  initial_mode: 'agent',
  our_identity: '+10000000000',
  connection_id: 'conn-assistant-line',
  connection: {
    connection_id: 'conn-assistant-line',
    account_identity: '+10000000000',
    refusal: null,
  },
  callback_url: null,
  turns_per_hour_override: null,
  reply_texts: null,
  locale: null,
  overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
};

/**
 * Serve the forced thread on the forced channel route with `records` (oldest first, each
 * stamped by its `minutesAgo`) as its whole transcript.
 *
 * @param {Page} page
 * @param {ForcedRecord[]} records
 */
async function stubForcedTranscript(page, records) {
  const stamped = stampedRecords(records);
  const newest = stamped.at(-1);
  if (newest === undefined) throw new Error('a forced transcript holds no record');
  await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
  await stubGet(
    page,
    `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/threads`,
    pageOf([
      {
        thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
        client_address: ATTACHMENT_TRANSCRIPT_ADDRESS,
        last_activity_at: newest.created_at,
        message_count: stamped.length,
        last_delivery_status: newest.delivery_status,
      },
    ]),
  );
  await stubGet(page, `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/thread/mode`, {
    mode: 'agent',
    source: 'route',
    thread_id: ATTACHMENT_TRANSCRIPT_THREAD,
  });
  // The transcript door reads newest first; the page reverses it to reading order.
  await stubGet(
    page,
    `/api/conversations/${ATTACHMENT_TRANSCRIPT_ROUTE}/transcript`,
    pageOf([...stamped].reverse(), {
      order: 'desc',
      person_id: null,
      person_addresses: null,
    }),
  );
}

// The bulk-reset frames select over three threads on the forced channel route above: enough
// for the header select-all, a multi-count action, and a result that mixes resets with one
// failure. Each thread's last activity is relative to the capture (like the pending-saves
// ages), so the list's relative "last spoke" labels read the same on every run.
const BULK_RESET_ROUTE = STUB_CHANNEL_ROUTE.route_name;

/** The thread id of the visitor at `address` on that route. */
const bulkResetThreadId = (/** @type {string} */ address) => `${BULK_RESET_ROUTE}/${address}`;

/** The address whose thread's reset the result frame fails. */
const BULK_RESET_FAILED_ADDRESS = '+10000000003';

const BULK_RESET_THREADS = [
  { address: '+10000000001', minutesAgo: 12, messages: 4, delivery: 'delivered' },
  { address: '+10000000002', minutesAgo: 3 * 60, messages: 2, delivery: 'delivered' },
  { address: BULK_RESET_FAILED_ADDRESS, minutesAgo: 2 * 24 * 60, messages: 7, delivery: 'failed' },
].map((thread) => ({ ...thread, thread_id: bulkResetThreadId(thread.address) }));

/** That address's thread: a turn is in flight on it, so its DELETE
 * answers 409 with the skeleton's `{ error }` message. */
const BULK_RESET_FAILED_THREAD = bulkResetThreadId(BULK_RESET_FAILED_ADDRESS);

const BULK_RESET_FAILURE = 'This thread has a turn in flight; try again once it settles.';

/** The action that opens the confirm, and the confirm's own label; both name the count. */
const BULK_RESET_ACTION = `Reset selected (${BULK_RESET_THREADS.length})`;

const BULK_RESET_CONFIRM = `Reset ${BULK_RESET_THREADS.length} threads`;

/**
 * The threads page the bulk-reset frames list, keeping only the threads in `present`.
 *
 * @param {Set<string>} present
 */
function bulkResetThreadsPage(present) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return pageOf(
    BULK_RESET_THREADS.filter((thread) => present.has(thread.thread_id)).map((thread) => ({
      thread_id: thread.thread_id,
      client_address: thread.address,
      last_activity_at: nowSeconds - thread.minutesAgo * 60,
      message_count: thread.messages,
      last_delivery_status: thread.delivery,
    })),
  );
}

/**
 * Serve the bulk-reset frames' doors: the forced route list, and the route's threads read
 * from a live set. With `answerDeletes`, the per-thread DELETE door is answered too: every
 * thread but the failing one resets and drops from the set, the failing one answers 409, and
 * no request reaches the live skeleton.
 *
 * @param {Page} page
 * @param {{ answerDeletes: boolean }} options
 */
async function stubBulkResetDoors(page, { answerDeletes }) {
  const present = new Set(BULK_RESET_THREADS.map((thread) => thread.thread_id));
  await stubGet(page, '/api/conversations', pageOf([STUB_CHANNEL_ROUTE]));
  await page.route(
    (url) => url.pathname === `/api/conversations/${BULK_RESET_ROUTE}/threads`,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: bulkResetThreadsPage(present) } });
    },
  );
  if (!answerDeletes) return;
  await page.route(
    (url) => url.pathname === `/api/conversations/${BULK_RESET_ROUTE}/thread`,
    async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }
      const threadId = new URL(route.request().url()).searchParams.get('thread_id') ?? '';
      if (threadId === BULK_RESET_FAILED_THREAD) {
        await route.fulfill({ status: 409, json: { error: BULK_RESET_FAILURE } });
        return;
      }
      present.delete(threadId);
      await route.fulfill({
        json: {
          data: { removed: 1, route_name: BULK_RESET_ROUTE, thread_id: threadId, states_erased: 0 },
        },
      });
    },
  );
}

/**
 * Tick every loaded thread through the header checkbox, then wait for the count action.
 *
 * @param {Page} page
 */
async function selectAllThreads(page) {
  await page.getByRole('checkbox', { name: 'Select all threads' }).click();
  await page
    .getByRole('button', { name: BULK_RESET_ACTION })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The conversation-route CREATE dialog for a TOOL target, framing the door-contract
    // section: the execution key and the five inline jq fields (Start / Reply / Cancel /
    // Resume / Extras) a tool route carries. The action opens the dialog and drives the
    // pickers: target `studio_demo_echo`, the channel door on `web`, a typed identity and the
    // first listed execution key, then scrolls the section into view. Nothing is
    // submitted, so no backend state is touched. The first listed key varies with the
    // keys' creation times, so the frame is nondeterministic.
    name: 'conversation-route-tool-contract',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    nondeterministic: true,
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await fillWebDoor(page, dialog);
      await pickFirstExecutionKey(page, dialog);
      // The door-contract jq fields are the shot's subject: wait on the Reply-expression
      // field and scroll the execution key to the top so the section is framed.
      await routeDialogField(page, 'Reply expression', { group: true }).waitFor({
        state: 'visible',
        timeout: 8000,
      });
      await routeDialogField(page, 'Runs as').evaluate((el) => {
        el.scrollIntoView({ block: 'start' });
      });
      // Move the pointer off the dialog so no field wears the hover border.
      await page.mouse.move(0, 0);
    },
  },
  {
    // The CREATE dialog for an agent target framing its Reply texts group: the route's own
    // words for replies the `web` door admits, one text per language, a reply not shown being
    // the built-in English. The action fills the required fields, adds two of the platform's
    // replies and gives each a text. Nothing is submitted, so no backend state is touched and the frame
    // is deterministic.
    name: 'conversation-route-reply-texts',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: stubAgentTemplates,
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await pickRouteOption(page, dialog, 'Agent', 'status-digest v3');
      await fillWebDoor(page, dialog);
      const replyTexts = dialog.getByRole('group', { name: 'Reply texts' });
      const addText = async (
        /** @type {string} */ reply,
        /** @type {string} */ tag,
        /** @type {string} */ text,
      ) => {
        await pickRouteOption(page, dialog, 'Add a platform reply', reply);
        const group = replyTexts.getByRole('group', { name: reply, exact: true });
        await group.getByRole('button', { name: 'Add a language' }).click();
        await group.getByRole('textbox', { name: 'Language' }).fill(tag);
        const field = group.getByRole('textbox', { name: 'Text' });
        await field.fill(text);
        return field;
      };
      await addText(
        'A message the person sent could not be handled.',
        'en',
        'Something went wrong, please try again.',
      );
      const pairingCode = await addText(
        'The person asked to link another conversation and is given a pairing code.',
        'en',
        'Your code is {pairing_code}. It works until {expires_at}.',
      );
      // Drop the focus and move the pointer off the dialog so no input wears the focus or
      // hover border, then scroll the group's heading and hint, which sit just above its
      // box, to the top of the dialog.
      await pairingCode.blur();
      await page.mouse.move(0, 0);
      await dialog.getByText('Reply texts', { exact: true }).evaluate((el) => {
        el.scrollIntoView({ block: 'start' });
      });
    },
  },
  {
    // The route CREATE dialog framing its Door group once the `web` channel is picked: the
    // "Our identity" field's description is that channel's own declared identity hint.
    name: 'conversation-route-channel-hint',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await fillWebDoor(page, dialog);
      await dialog
        .getByText('Any name you choose', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      // Drop the typed field's focus ring and the pointer's hover border from the frame.
      await dialog.getByRole('textbox', { name: 'Our identity' }).blur();
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Door', { group: true }),
  },
  {
    // The route CREATE dialog framing its Target group when the session may not list
    // agents: `GET /api/agents` answers 403, so the Agent picker draws its refused note.
    name: 'conversation-route-no-grant',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/agents',
        async (route) => {
          if (route.request().method() !== 'GET') {
            await route.fallback();
            return;
          }
          await route.fulfill({ status: 403, json: { error: 'Forbidden' } });
        },
      );
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await dialog
        .getByText('This session cannot list agents', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Target', { group: true }),
  },
  {
    // The route EDIT dialog framing its Runs as field for a session whose
    // stored route runs as another identity: the key is not a listed key of this session,
    // and the field says whose identity it is not. The routes list carries one stub route
    // the framed session's owner owns, bound to `svc-other`; the session answer is the live
    // one laid over with a fixed key and owner, so the owner's Edit shows on the row.
    name: 'conversation-route-key-not-own',
    path: '/conversations',
    wait: `button[aria-label="Edit route ${STUB_CHANNEL_ROUTE.route_name}"]`,
    setup: async (page) => {
      await stubGet(
        page,
        '/api/conversations',
        pageOf([{ ...STUB_CHANNEL_ROUTE, owner: FRAMED_SESSION_OWNER, runs_as: 'svc-other' }]),
      );
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
    },
    action: async (page) => {
      await page
        .getByRole('button', { name: `Edit route ${STUB_CHANNEL_ROUTE.route_name}` })
        .click();
      await page
        .getByRole('dialog')
        .getByText(
          `svc-other is not this session's identity (${FRAMED_SESSION_USER}), so the server will refuse it on save.`,
        )
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Runs as'),
  },
  {
    // The route CREATE dialog framing its Runs as field with this session's own
    // identity picked, for an api-key session whose owner holds no listed keys: the field
    // says the route runs as that identity with its live grants, and how to mint a
    // narrower key. The key list is stubbed empty and the session answer is the live one
    // laid over with the key's owner and principal.
    name: 'conversation-route-own-identity',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await stubGet(page, '/api/auth/tokens-payload', []);
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Agent');
      await pickRouteOption(
        page,
        dialog,
        'Runs as',
        `${FRAMED_SESSION_USER} — this session's identity`,
      );
      await dialog
        .getByText(
          `This runs as this session's own identity, ${FRAMED_SESSION_USER}, with its live grants.`,
          { exact: true },
        )
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Runs as'),
  },
  {
    // The route CREATE dialog framing its Target group on a Session target: the line under
    // the picker and one of the caller's open sessions picked. The session list is
    // stubbed; nothing is submitted.
    name: 'conversation-route-session-target',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    setup: async (page) => {
      await stubGet(page, '/api/sessions', { items: [DOCS_SESSION], total: 1 });
    },
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Session');
      await pickRouteOption(page, dialog, 'Session', DOCS_SESSION_OPTION);
      await page.mouse.move(0, 0);
    },
    frame: (page) => routeDialogField(page, 'Target', { group: true }),
  },
  {
    // The route CREATE dialog's Reply expression on a tool target, opened in the visual jq
    // editor with its Legend shown: the Data rows naming what `.` and `$turn` hold for a
    // tool, an agent and a session target. Nothing is submitted.
    name: 'conversation-route-reply-legend',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      const dialog = await openRouteDialog(page, 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await dialog
        .getByRole('button', { name: 'Open the visual editor for Reply expression' })
        .click();
      await page.getByRole('button', { name: 'Legend', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Legend' })
        .getByText('Data', { exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog', { name: 'Legend' }),
  },
  {
    // The per-target config CREATE dialog on a tool target once a re-read of the tool
    // descriptions and of the states catalog failed: the dialog keeps the target and the
    // binding it drew, and its line above the content says the failed re-read with a Retry.
    // The re-reads are answered 503 (forced); nothing is submitted.
    name: 'conversation-config-refresh-failed',
    path: '/conversations',
    wait: 'button:has-text("Create route")',
    action: async (page) => {
      await page.getByRole('tab', { name: 'Per-target configs' }).click();
      const read = (/** @type {string} */ pathname) =>
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === pathname &&
            response.request().method() === 'GET' &&
            response.ok(),
          { timeout: WAIT_TIMEOUT },
        );
      const opened = Promise.all([read('/api/tools/tags'), read('/api/states')]);
      await page.getByRole('button', { name: 'Create config' }).click();
      const dialog = page.getByRole('dialog');
      await pickRouteOption(page, dialog, 'Target kind', 'Tool');
      await pickRouteOption(page, dialog, 'Tool', 'studio_demo_echo');
      await opened;
      await failRereads(page, ['/api/tools/tags', '/api/states'], 'The service is restarting.');
      await dialog
        .getByText('Could not refresh', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // The conversation monitor at its deepest level — the master/detail split the docs
    // describe — reached by the deep link the page's own thread rows write: the seeded
    // route's thread list on the leading edge, the seeded thread's transcript beside it.
    // The wait is the threads TABLE, which renders only for a non-empty listing (an empty
    // route renders "No threads yet" instead), and the action requires a rendered exchange
    // so the detail pane is a real transcript rather than a skeleton or an empty state.
    //
    // Nondeterministic: both panes label their instants RELATIVELY ("now", "2 minutes
    // ago") against the moment of capture, and the records are stamped server-side when
    // the seed drives their turns — so the labels differ every run. Gated out of the
    // automated pipeline (SKIP_NONDETERMINISTIC_SHOTS); recaptured on a manual full run
    // when the monitor's UI changes.
    name: 'conversations',
    seedVariables: ['STUDIO_CONVERSATION_ROUTE', 'STUDIO_CONVERSATION_THREAD'],
    nondeterministic: true,
    path: `/conversations?route=${encodeURIComponent(CONVERSATION_ROUTE)}&thread=${encodeURIComponent(CONVERSATION_THREAD)}`,
    wait: '[data-testid="conversation-threads-table"]',
    action: async (page) => {
      await page
        .locator('[data-testid="conversation-exchange"]')
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // A transcript whose visitor turn carries typed inbound attachments — a served image
    // inline and a document download chip — forced through a route override (the live demo
    // backend mints none). The record is stamped relative to the capture, so the frame is
    // the same on every run.
    name: 'conversation-inbound-attachments',
    path: FORCED_TRANSCRIPT_PATH,
    wait: '[data-testid="media-document"]',
    setup: async (page) => {
      await stubForcedTranscript(page, [ATTACHMENT_TRANSCRIPT_RECORD]);
      await page.route(
        (url) => url.pathname.startsWith('/api/interactions/media/'),
        async (route) => {
          await route.fulfill({ contentType: 'image/png', body: ATTACHMENT_PNG });
        },
      );
    },
    // Centre the document chip so the image, its caption and the chip are all in frame.
    action: async (page) => {
      await page
        .getByRole('link', { name: 'report.pdf' })
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // A transcript whose visitor turns quote earlier messages, forced through route overrides
    // (the live demo backend runs no channel that quotes): a held quote with its text above the
    // message and a quote the thread does not hold, naming its id. The shot is the whole
    // transcript card, which runs past the viewport. The records are stamped relative to the
    // capture, so the frame is the same on every run.
    name: 'conversation-inbound-reply-to',
    path: FORCED_TRANSCRIPT_PATH,
    wait: '[data-testid="exchange-quote"][data-status="not_found"]',
    setup: async (page) => {
      await stubForcedTranscript(page, REPLY_TO_TRANSCRIPT_RECORDS);
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByTestId('conversation-transcript') })
        .last(),
  },
  {
    // A transcript carrying the platform's own sends beside a visitor turn, forced through
    // route overrides (the live demo backend records no channel sends). The two delivery
    // details are opened, and the shot is the whole transcript card, which runs past the
    // viewport. The records are stamped relative to the capture, so the frame is the same on
    // every run.
    name: 'conversation-transcript-sends',
    path: FORCED_TRANSCRIPT_PATH,
    wait: '[data-testid="exchange-mid-turn-send"]',
    setup: async (page) => {
      await stubForcedTranscript(page, SENDS_TRANSCRIPT_RECORDS);
    },
    action: async (page) => {
      await openDeliveryDetail(page, 'Your weekly summary is ready.');
      await openDeliveryDetail(page, 'Your export link expires tomorrow.');
      await page
        .getByTestId('conversation-transcript')
        .getByText('Sent, outcome unknown')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByTestId('conversation-transcript') })
        .last(),
  },
  {
    // A visitor message's React action and the popover it opens, on a one-turn transcript
    // forced through route overrides. The popover is drawn outside the transcript card, so the
    // shot is the viewport. Nothing is sent. The record is stamped relative to the capture, so
    // the frame is the same on every run.
    name: 'conversation-message-react',
    path: FORCED_TRANSCRIPT_PATH,
    wait: `role=button[name="${REACT_ACTION}"]`,
    setup: async (page) => {
      await stubForcedTranscript(page, [REACT_TRANSCRIPT_RECORD]);
    },
    action: async (page) => {
      const react = page.getByRole('button', { name: REACT_ACTION });
      await react.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await react.click();
      await page
        .getByRole('dialog', { name: REACT_ACTION })
        .getByRole('textbox', { name: 'Emoji' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      // Move the pointer off the action so it wears no hover style.
      await page.mouse.move(0, 0);
    },
  },
  {
    // The thread list's multi-select surface over the forced route's three threads: the header
    // checkbox ticks every loaded row and reveals the "Reset selected (3)" danger action. The
    // DELETE capability the action is gated on comes from the full-admin key.
    name: 'conversation-bulk-reset-select',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: false });
    },
    action: selectAllThreads,
  },
  {
    // The "Reset selected threads" confirm, whose copy and confirm label name the count. It is
    // never confirmed, so nothing is deleted.
    name: 'conversation-bulk-reset-confirm',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: false });
    },
    action: async (page) => {
      await selectAllThreads(page);
      await page.getByRole('button', { name: BULK_RESET_ACTION }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: BULK_RESET_CONFIRM })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The per-item result of a confirmed reset: the stubbed DELETE door resets two threads,
    // which drop from the list, and answers 409 for the third, which stays as a failed row
    // with its reason and a Retry beside the "2 threads reset." summary.
    name: 'conversation-bulk-reset-result',
    path: `/conversations?route=${encodeURIComponent(BULK_RESET_ROUTE)}`,
    wait: '[data-testid="conversation-threads-table"]',
    setup: async (page) => {
      await stubBulkResetDoors(page, { answerDeletes: true });
    },
    action: async (page) => {
      await selectAllThreads(page);
      await page.getByRole('button', { name: BULK_RESET_ACTION }).click();
      await page.getByRole('dialog').getByRole('button', { name: BULK_RESET_CONFIRM }).click();
      await page
        .getByTestId('conversation-bulk-reset-result')
        .getByRole('button', { name: 'Retry' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
