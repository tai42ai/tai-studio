/**
 * Interactions inbox — the form preview for a per-send `data` + `pages` ask, and the
 * caller's platform-drawn texts on both the form and the non-form questions, against the
 * LIVE boot skeleton with the paged pending door and the SSE stream stubbed via
 * `page.route` (the boot skeleton seeds no pending questions), exactly as
 * `interactions.spec.ts` drives the inbox.
 *
 * A pending `form` question carrying `format_payload.schema` + `data` (prefilled values
 * and a per-send option list) + `pages` renders: the schema controls prefilled from
 * `data.values`; a `format: date` field as the browser's native date control
 * (`<input type="date">`, prefilled with the `YYYY-MM-DD` value); one `inputMode` string
 * field per kind, each drawing its native control or keyboard hint (`email`/`url`/`tel`
 * as the matching `<input type>`, `numeric`/`decimal` as a text box with the `inputmode`
 * keyboard hint, `text` plain) with the value kept as the typed string; a re-optioned field
 * (`choice`) as a CHOICE of the send's values rather than a free control, each drawn by its
 * label, with its second line (`description`) after it and none for a null one; a `control: chips` choice as a ChipGroup (single
 * for a string enum, multi for an array of enum strings); a `control: textarea` string as
 * a `<textarea>` with a live length counter; a short `control: dropdown` choice as a
 * select, captured open in both themes; a drawable `rangeStart` date pair as ONE
 * range control (and the two-field degrade when a sibling's `visibleWhen` names an end);
 * the two pages as REAL navigable steps (a "Step N of M" status with the caller's
 * `button_label` / `wording.form.back` words, only the current step's fields shown).
 *
 * A pending non-form question renders its answer control with the caller's one `wording`
 * catalogue where the inbox draws one: a `select`'s choice prompt (`wording.choice.label`)
 * and submit button (`wording.answer.submit`), a `confirm`'s affirmative and negative
 * buttons (`wording.answer.confirm` / `.decline`), a `text`'s reply placeholder
 * (`wording.answer.reply_hint`), an `external` link's open button (`wording.answer.open`);
 * a page-less `form` draws its terminal button (`wording.form.submit`) and a field's picker
 * placeholder (`wording.form.fields[name].choice_label`). A form field's caller sentence
 * (`wording.form.fields[name].invalid`) stands in for the surface's own word on a value of
 * the wrong shape, while a missing required value keeps its required message. A reaction's
 * `display` value for an image slot draws through the scheme-gated image: a safe source is
 * drawn, `null` returns the block's alt text, and a source the gate refuses is not drawn.
 * A reaction's `null` for a field value clears that field: its control shows empty, a
 * cleared required field is held back with its required message, and the answer carries
 * no key for a cleared optional field. Abstract fixtures only. The form shot pair is captured in both themes, by tokens, for visual
 * review.
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { placeholderPng } from '../scripts/placeholder-png.mjs';
import { seedCredential } from './helpers';

/** Where the preview shots land: `FORM_SHOTS_DIR` when set, else the gitignored
 * `test-results/` beside the suite. */
const OUT_DIR =
  process.env.FORM_SHOTS_DIR ??
  fileURLToPath(new URL('../test-results/form-shots', import.meta.url));
const VIEWPORT = { width: 1440, height: 900 } as const;

/** One pending form ask: an abstract schema — `starts_on` (a `format: date` string),
 * `count`/`notes` prefilled, a per-send option list on `choice`, one `inputMode` string
 * field per kind (`contact`→email, `site`→url, `phone`→tel, `code`→numeric,
 * `amount`→decimal, `note`→text), a `control: chips` choice as a string enum (`priority`)
 * and an array of enum strings (`tags`), a `control: textarea` string with a drawn
 * maximum (`summary`), a drawable date range (`period_start`/`period_end`) and a date pair a
 * sibling's `visibleWhen` keeps as two fields (`win_start`/`win_end` + `win_note`), and
 * four ordered pages. `code` is prefilled `"007"` to show a numeric field keeps the typed
 * string (a keyboard hint, never a number coercion). The `pages` carry the caller's
 * primary-button words (`button_label`) and `wording.form.back` carries the caller's Back
 * word. */
const FORM_INTERACTION = {
  interaction_id: 'form-preview-1',
  group_id: 'form-preview-1',
  answer_format: 'form',
  question: 'Fill in the details',
  created_at: '2026-08-01T00:00:00.000Z',
  timeout_at: '2026-08-09T00:00:00.000Z',
  sensitive: false,
  format_payload: {
    schema: {
      type: 'object',
      properties: {
        starts_on: { type: 'string', format: 'date' },
        choice: { type: 'string' },
        count: { type: 'integer' },
        contact: { type: 'string', inputMode: 'email' },
        site: { type: 'string', inputMode: 'url' },
        phone: { type: 'string', inputMode: 'tel' },
        code: { type: 'string', inputMode: 'numeric' },
        amount: { type: 'string', inputMode: 'decimal' },
        note: { type: 'string', inputMode: 'text' },
        notes: { type: 'string' },
        // `control: chips` — a string enum draws as a single-select chip grid, an array
        // of enum strings as a multi-select chip grid.
        priority: { type: 'string', enum: ['low', 'medium', 'high'], control: 'chips' },
        tags: {
          type: 'array',
          items: { type: 'string', enum: ['alpha', 'beta', 'gamma'] },
          control: 'chips',
        },
        // `control: textarea` — a multi-line text control; `maxLength` draws a live counter.
        summary: { type: 'string', control: 'textarea', maxLength: 200 },
        // A drawable date range: the END names its START in `rangeStart`; both are
        // `format: date`, neither is depended on, so the pair draws as ONE range control.
        period_start: { type: 'string', format: 'date', title: 'Period start' },
        period_end: {
          type: 'string',
          format: 'date',
          title: 'Period end',
          rangeStart: 'period_start',
        },
        // A date pair that CANNOT merge: `win_note`'s `visibleWhen` names the end, so
        // merging would strand its predicate — the pair stays two date fields (the
        // documented degrade), and the sibling resolves against the scalar end control.
        win_start: { type: 'string', format: 'date', title: 'Window start' },
        win_end: {
          type: 'string',
          format: 'date',
          title: 'Window end',
          rangeStart: 'win_start',
        },
        win_note: {
          type: 'string',
          title: 'Window note',
          visibleWhen: { field: 'win_end', notEmpty: true },
        },
      },
    },
    data: {
      values: { starts_on: '2026-08-05', count: 3, code: '007', notes: 'a note' },
      options: {
        choice: [
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
        ],
      },
    },
    pages: [
      {
        title: 'Basics',
        elements: [
          { kind: 'field', name: 'starts_on' },
          { kind: 'field', name: 'choice' },
          { kind: 'field', name: 'count' },
          { kind: 'field', name: 'contact' },
          { kind: 'field', name: 'site' },
          { kind: 'field', name: 'phone' },
          { kind: 'field', name: 'code' },
          { kind: 'field', name: 'amount' },
          { kind: 'field', name: 'note' },
        ],
        // The caller's word for the page's primary (advance) button, else "Next".
        button_label: 'Continue',
      },
      {
        title: 'Controls',
        elements: [
          { kind: 'field', name: 'priority' },
          { kind: 'field', name: 'tags' },
          { kind: 'field', name: 'summary' },
        ],
      },
      {
        title: 'Dates',
        elements: [
          { kind: 'field', name: 'period_start' },
          { kind: 'field', name: 'period_end' },
          { kind: 'field', name: 'win_start' },
          { kind: 'field', name: 'win_end' },
          { kind: 'field', name: 'win_note' },
        ],
      },
      // The caller's word for the LAST page's primary (submit) button, else "Submit".
      { title: 'Extras', elements: [{ kind: 'field', name: 'notes' }], button_label: 'Send' },
    ],
    // The caller's one wording catalogue. The inbox draws the form inline, so of the form
    // chapter it reads `back` here (the stepped form's Back button).
    wording: { form: { back: 'Previous' } },
  },
};

/** The paged base the form preview seeds from — one pending form question. */
const PENDING_PAGE = {
  data: {
    items: [FORM_INTERACTION],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** One pending form question whose per-send options carry a second line: `early` with a
 * `description`, `late` with a null one. */
const SECOND_LINE_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'form-second-line-1',
        group_id: 'form-second-line-1',
        answer_format: 'form',
        question: 'Pick a slot',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        sensitive: false,
        format_payload: {
          schema: { type: 'object', properties: { slot: { type: 'string' } } },
          data: {
            options: {
              slot: [
                { value: 'early', label: 'Early', description: 'Opens at 9:00' },
                { value: 'late', label: 'Late', description: null },
              ],
            },
          },
        },
      },
    ],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** Five pending questions, each drawing a caller-labelled control from the one `wording`
 * catalogue: a 4-option `select` (a Select past five options, prompt from
 * `wording.choice.label`, submit from `wording.answer.submit`), a `confirm` (affirmative
 * from `wording.answer.confirm`, negative from `wording.answer.decline`), a `text` (reply
 * placeholder from `wording.answer.reply_hint`, submit from `wording.answer.submit`), an
 * `external` link (open button from `wording.answer.open`), and a page-less `form` (terminal
 * button from `wording.form.submit`, a select field's placeholder from
 * `wording.form.fields[name].choice_label`). */
const LABELS_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'sel-1',
        group_id: 'sel-1',
        sensitive: false,
        answer_format: 'select',
        question: 'Which lane should we use?',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          options: ['north', 'south', 'east', 'west', 'center', 'any'],
          wording: { choice: { label: 'Pick a lane' }, answer: { submit: 'Send pick' } },
        },
      },
      {
        interaction_id: 'cf-1',
        group_id: 'cf-1',
        sensitive: false,
        answer_format: 'confirm',
        question: 'Ready to proceed?',
        created_at: '2026-08-01T00:00:01.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: { wording: { answer: { confirm: 'Approve', decline: 'Not now' } } },
      },
      {
        interaction_id: 'tx-1',
        group_id: 'tx-1',
        sensitive: false,
        answer_format: 'text',
        question: 'Any extra notes?',
        created_at: '2026-08-01T00:00:02.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          wording: { answer: { reply_hint: 'Type your reply here', submit: 'Send answer' } },
        },
      },
      {
        interaction_id: 'ex-1',
        group_id: 'ex-1',
        sensitive: false,
        answer_format: 'external',
        question: 'Review the external portal',
        created_at: '2026-08-01T00:00:03.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          url: 'https://example.com/portal',
          wording: { answer: { open: 'Open portal' } },
        },
      },
      {
        interaction_id: 'sf-1',
        group_id: 'sf-1',
        sensitive: false,
        answer_format: 'form',
        question: 'Choose a lane and submit',
        created_at: '2026-08-01T00:00:04.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          // A six-option enum draws as a select (above the radio threshold), so its
          // placeholder is observable; a page-less form takes `wording.form.submit`.
          schema: {
            type: 'object',
            properties: {
              lane: {
                type: 'string',
                enum: ['north', 'south', 'east', 'west', 'up', 'down'],
                title: 'Lane',
              },
            },
          },
          wording: {
            form: { submit: 'Send it', fields: { lane: { choice_label: 'Pick a lane' } } },
          },
        },
      },
    ],
    total: 5,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** One page-less pending `form` whose required `code` field carries a `pattern` and the
 * caller's `wording.form.fields.code.invalid` sentence; the optional `note` field carries a
 * `pattern` and no sentence, so it keeps the surface's own word. */
const INVALID_WORDING_ITEM = {
  interaction_id: 'iw-1',
  group_id: 'iw-1',
  sensitive: false,
  answer_format: 'form',
  question: 'Enter a code',
  created_at: '2026-08-01T00:00:00.000Z',
  timeout_at: '2026-08-09T00:00:00.000Z',
  format_payload: {
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string', pattern: '^[A-Z]{3}$', title: 'Code' },
        note: { type: 'string', pattern: '^[a-z]+$', title: 'Note' },
      },
      required: ['code'],
    },
    wording: { form: { fields: { code: { invalid: 'Use three capital letters' } } } },
  },
};

/** The inbox page holding that one ask. */
const INVALID_WORDING_PAGE = {
  data: {
    items: [INVALID_WORDING_ITEM],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** One pending `form` whose required three-option choice names `control: dropdown`. */
const DROPDOWN_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'dd-1',
        group_id: 'dd-1',
        sensitive: false,
        answer_format: 'form',
        question: 'Set the alert level',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              level: {
                type: 'string',
                enum: ['low', 'medium', 'high'],
                title: 'Level',
                control: 'dropdown',
              },
            },
            required: ['level'],
          },
        },
      },
    ],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** One pending `form` in a right-to-left language: a named choice drawn as radios, a yes/no
 * drawn as radios with the caller's words, a date and time, and a text field. */
const RIGHT_TO_LEFT_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'rtl-1',
        group_id: 'rtl-1',
        sensitive: false,
        answer_format: 'form',
        question: 'מתי ואיך להתחיל?',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              size: {
                type: 'string',
                title: 'גודל',
                control: 'radio',
                oneOf: [
                  { const: 's', title: 'קטן' },
                  { const: 'l', title: 'גדול', description: 'עד 20 פריטים' },
                ],
              },
              agree: { type: 'boolean', title: 'להתחיל מיד', control: 'radio' },
              at: { type: 'string', format: 'date-time', title: 'מועד' },
              note: { type: 'string', title: 'הערה' },
            },
            required: ['size', 'agree', 'at'],
          },
          wording: {
            form: { submit: 'שליחה', fields: { agree: { true_label: 'כן', false_label: 'לא' } } },
          },
        },
      },
    ],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** A form ask of two chip fields, one choice and several, over the same three words. */
const chipsPage = (question: string, words: readonly string[]) => ({
  data: {
    items: [
      {
        ...RIGHT_TO_LEFT_PAGE.data.items[0],
        interaction_id: 'chips-1',
        group_id: 'chips-1',
        question,
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              one: { type: 'string', title: question, enum: words, control: 'chips' },
              many: {
                type: 'array',
                title: question,
                items: { type: 'string', enum: words },
                control: 'chips',
              },
            },
          },
        },
      },
    ],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
});

/** The same form ask with a caller `required` sentence on its required field. */
const REQUIRED_WORDING_PAGE = {
  data: {
    items: [
      {
        ...INVALID_WORDING_ITEM,
        interaction_id: 'rw-1',
        group_id: 'rw-1',
        format_payload: {
          ...INVALID_WORDING_ITEM.format_payload,
          wording: {
            form: {
              fields: {
                code: { invalid: 'Use three capital letters', required: 'Enter the code first' },
              },
            },
          },
        },
      },
    ],
    total: 1,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** A tail-only stream: an open SSE body with no backlog and no delta frames. */
const STREAM_BODY = [':keepalive', '', ''].join('\n');

/** Stub the inbox doors around a given pending page (the credential, an empty channels
 * catalog, the paged pending set, and a tail-only stream). */
async function stubInbox(page: Page, pending: unknown = PENDING_PAGE): Promise<void> {
  await seedCredential(page);
  // The inbox's "Delivery channels" catalog card GETs this on mount; an empty catalog
  // renders its own quiet note, keeping the shot to the form preview under test.
  await page.route(
    (url) => url.pathname === '/api/channels',
    async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: { channels: [] } }),
      });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/interactions',
    async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(pending),
      });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/interactions/stream',
    async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
        body: STREAM_BODY,
      });
    },
  );
}

/** From the middle one of three `items` drawn side by side, Left goes to the one at its left and
 * Right to the one at its right. */
async function expectArrowsFollowTheEye(
  page: Page,
  items: Locator,
  rightToLeft: boolean,
): Promise<void> {
  await expect(items).toHaveCount(3);
  const xs = await items.evaluateAll((drawn) => drawn.map((el) => el.getBoundingClientRect().x));
  const [first = 0, middle = 0, last = 0] = xs;
  expect(rightToLeft ? first > middle && middle > last : first < middle && middle < last).toBe(
    true,
  );
  const [left, right] = rightToLeft ? [2, 0] : [0, 2];
  for (const [key, neighbour] of [
    ['ArrowLeft', left],
    ['ArrowRight', right],
  ] as const) {
    await items.nth(1).click();
    await expect(items.nth(1)).toBeFocused();
    // Held as a finger holds it: a radio group chooses only while the key is down.
    await page.keyboard.press(key, { delay: 80 });
    await expect(items.nth(neighbour)).toBeFocused();
  }
}

test.describe('', { tag: needs() }, () => {
  test.use({ viewport: VIEWPORT });

  test('the form preview shows prefilled values, the per-send options, the drawn controls, and navigable stepped pages', async ({
    page,
  }) => {
    await stubInbox(page);
    // Load in a genuine light context so the first paint themes light, matching the
    // frame captured below (mirrors `states-shots.spec.ts`, which pins the scheme on the
    // context before it navigates).
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/interactions');

    const card = page.getByTestId('interaction-card').filter({ hasText: 'Fill in the details' });
    await expect(card).toBeVisible();

    // The form renders as a REAL stepper: a "Step N of M — Title" status and the caller's
    // navigation words, showing only the current page's fields. The first step is "Basics".
    const stepStatus = card.getByTestId('form-step-status');
    await expect(stepStatus).toContainText('Step 1 of 4 — Basics');

    // Block 1 — prefilled values on the Basics step: the schema controls are filled from
    // `data.values`. The `format: date` field renders the browser's native date control,
    // prefilled with the ISO `YYYY-MM-DD` value it posts unchanged.
    const startsOn = card.getByLabel('starts_on');
    await expect(startsOn).toHaveAttribute('type', 'date');
    await expect(startsOn).toHaveValue('2026-08-05');
    await expect(card.getByLabel('count')).toHaveValue('3');
    // `notes` belongs to the last page, so the stepper does not show it on step one.
    await expect(card.getByLabel('notes')).toHaveCount(0);

    // Block 2 — the re-optioned `choice`: a choice of the send's values (two options render
    // as radios; SchemaForm falls back to a select above three), never a free text input
    // an operator could type an out-of-list value into.
    await expect(card.getByRole('radio', { name: 'Option A' })).toBeVisible();
    await expect(card.getByRole('radio', { name: 'Option B' })).toBeVisible();
    await expect(card.getByRole('textbox', { name: 'choice' })).toHaveCount(0);

    // Block 3b — the `inputMode` string fields on the Basics step each draw their kind's
    // native control or keyboard hint. `email`/`url`/`tel` select the matching native
    // `<input type>`; `numeric`/`decimal` keep a text box and set the HTML `inputmode`
    // keyboard hint; `text` is a plain text box with no hint. The value stays the typed
    // string throughout — `code`, prefilled "007", keeps its leading zeros.
    await expect(card.getByLabel('contact', { exact: true })).toHaveAttribute('type', 'email');
    await expect(card.getByLabel('site', { exact: true })).toHaveAttribute('type', 'url');
    await expect(card.getByLabel('phone', { exact: true })).toHaveAttribute('type', 'tel');

    const code = card.getByLabel('code', { exact: true });
    await expect(code).toHaveAttribute('type', 'text');
    await expect(code).toHaveAttribute('inputmode', 'numeric');
    await expect(code).toHaveValue('007');

    const amount = card.getByLabel('amount', { exact: true });
    await expect(amount).toHaveAttribute('type', 'text');
    await expect(amount).toHaveAttribute('inputmode', 'decimal');

    const note = card.getByLabel('note', { exact: true });
    await expect(note).toHaveAttribute('type', 'text');
    await expect(note).not.toHaveAttribute('inputmode');

    // Block 3c — the caller's primary-button word: the Basics page's `button_label` is
    // "Continue", so the advance button reads it in place of the surface's own "Next".
    const advance = card.getByRole('button', { name: 'Continue' });
    await expect(advance).toBeVisible();
    await expect(card.getByRole('button', { name: 'Next' })).toHaveCount(0);

    // The light shot of the Basics step — a genuine themed first paint, captured before any
    // navigation so it reads the step the schema controls fill.
    await mkdir(OUT_DIR, { recursive: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.screenshot({ path: `${OUT_DIR}/form-preview-light.png` });

    // Block 4 — advance to "Controls": the `control: chips` and `control: textarea` draws.
    await advance.click();
    await expect(stepStatus).toContainText('Step 2 of 4 — Controls');

    // A string enum with `control: chips` draws as a single-select chip grid: a field group
    // named by its field, wrapping a radiogroup of `role="radio"` pill chips. Choosing one checks it.
    const priority = card.getByRole('group', { name: 'priority' });
    await expect(priority).toBeVisible();
    await expect(card.getByRole('radiogroup')).toBeVisible();
    const medium = card.getByRole('radio', { name: 'medium' });
    await expect(medium).toHaveClass(/tai-chip/);
    await expect(medium).toHaveAttribute('aria-checked', 'false');
    await medium.click();
    await expect(medium).toHaveAttribute('aria-checked', 'true');

    // An array of enum strings with `control: chips` draws as a multi-select chip grid: a
    // group named by its field, of `aria-pressed` toggle-button pill chips. Any number toggle.
    const tags = card.getByRole('group', { name: 'tags' });
    await expect(tags).toBeVisible();
    const alpha = card.getByRole('button', { name: 'alpha' });
    await expect(alpha).toHaveClass(/tai-chip/);
    await expect(alpha).toHaveAttribute('aria-pressed', 'false');
    await alpha.click();
    await expect(alpha).toHaveAttribute('aria-pressed', 'true');

    // A string with `control: textarea` draws as a multi-line `<textarea>`; its `maxLength`
    // caps input AND draws a live "n / max" counter that follows the typed length.
    const summary = card.getByLabel('summary');
    await expect(summary).toHaveAttribute('maxlength', '200');
    expect(await summary.evaluate((el) => el.tagName)).toBe('TEXTAREA');
    await expect(card.getByText('0 / 200')).toBeVisible();
    await summary.fill('hello');
    await expect(card.getByText('5 / 200')).toBeVisible();

    // Block 5 — advance to "Dates": the date-range draws (merged pair, and the two-field
    // degrade). This page carries no `button_label`, so the advance button is "Next".
    await card.getByRole('button', { name: 'Next' }).click();
    await expect(stepStatus).toContainText('Step 3 of 4 — Dates');

    // The drawable pair (`period_start`/`period_end`) renders as ONE range control: a group
    // labelled with both ends' titles, holding the two native date inputs side by side.
    const periodRange = card.getByRole('group', { name: 'Period start – Period end' });
    await expect(periodRange).toBeVisible();
    await expect(card.getByLabel('Period start', { exact: true })).toHaveAttribute('type', 'date');
    await expect(card.getByLabel('Period end', { exact: true })).toHaveAttribute('type', 'date');

    // The pair a sibling depends on (`win_note.visibleWhen` names `win_end`) does NOT merge:
    // there is no combined range group, and the two ends draw as separate date fields so the
    // sibling's predicate resolves against the scalar end control.
    await expect(card.getByText('Window start – Window end')).toHaveCount(0);
    const winEnd = card.getByLabel('Window end');
    await expect(card.getByLabel('Window start')).toHaveAttribute('type', 'date');
    await expect(winEnd).toHaveAttribute('type', 'date');
    // The sibling is hidden until its `visibleWhen` field is non-empty; filling the end
    // (the separate scalar control) reveals it.
    await expect(card.getByLabel('Window note')).toHaveCount(0);
    await winEnd.fill('2026-09-10');
    await expect(card.getByLabel('Window note')).toBeVisible();

    // Block 6 — advance to "Extras": the last page shows its only field, `notes`, prefilled
    // from `data.values`, and its primary button carries the caller's `button_label` "Send"
    // in place of the surface's own "Submit".
    await card.getByRole('button', { name: 'Next' }).click();
    await expect(stepStatus).toContainText('Step 4 of 4 — Extras');
    await expect(card.getByLabel('notes')).toHaveValue('a note');
    await expect(card.getByRole('button', { name: 'Send' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Submit' })).toHaveCount(0);

    // Block 7 — the caller's Back word: `wording.form.back` is "Previous", so the back
    // button reads it in place of the surface's own "Back"; it steps back one page.
    const back = card.getByRole('button', { name: 'Previous' });
    await expect(back).toBeVisible();
    await expect(card.getByRole('button', { name: 'Back' })).toHaveCount(0);
    await back.click();
    await expect(stepStatus).toContainText('Step 3 of 4 — Dates');

    // The dark shot: a GENUINE themed first paint. A reload resets the stepper to the
    // Basics step and repaints every native control for the dark scheme — a runtime
    // colour-scheme toggle without a reload is not enough, because Chromium leaves a
    // native form control (`<input>`, `<textarea>`) painted for its load-time scheme, so
    // its token-driven `var()` background does not repaint; a dark frame captured that way
    // shows a light input fill under dark text even though the control is themed.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(card).toBeVisible();
    await expect(stepStatus).toContainText('Step 1 of 4 — Basics');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: `${OUT_DIR}/form-preview-dark.png` });
  });

  test('a short list with `control: dropdown` draws as a select, required and chosen by keyboard', async ({
    page,
  }) => {
    await stubInbox(page, DROPDOWN_PAGE);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/interactions');

    const card = page.getByTestId('interaction-card').filter({ hasText: 'Set the alert level' });
    const level = card.getByRole('combobox', { name: 'Level' });
    await expect(level).toHaveText('Select…');
    await expect(card.getByRole('radio')).toHaveCount(0);

    await card.getByRole('button', { name: 'Submit' }).click();
    await expect(level).toHaveAttribute('aria-invalid', 'true');

    await level.press('Enter');
    await expect(page.getByRole('option')).toHaveText(['low', 'medium', 'high']);
    await expect(page.getByRole('option', { name: 'low' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'medium' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(level).toHaveText('medium');

    // Both themes, each a genuine first paint (see the form preview test for why a reload).
    await mkdir(OUT_DIR, { recursive: true });
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await level.press('Enter');
      await expect(page.getByRole('option')).toHaveCount(3);
      await page.screenshot({ path: `${OUT_DIR}/form-dropdown-${theme}.png` });
    }
  });

  test('a sent choice is drawn by its name and its second line, and by its name alone for a null description', async ({
    page,
  }) => {
    await stubInbox(page, SECOND_LINE_PAGE);
    await page.goto('/interactions');

    const card = page.getByTestId('interaction-card').filter({ hasText: 'Pick a slot' });
    await expect(card.getByRole('radio', { name: 'Early — Opens at 9:00' })).toBeVisible();
    await expect(card.getByRole('radio', { name: 'Late', exact: true })).toBeVisible();
  });

  test.describe('in a browser of another time zone', () => {
    test.use({ timezoneId: 'Asia/Jerusalem' });

    test("a right-to-left form reads from the right and answers with the browser's offset", async ({
      page,
    }) => {
      await stubInbox(page, RIGHT_TO_LEFT_PAGE);
      const answers: unknown[] = [];
      await page.route('**/api/interactions/rtl-1/answer', async (route) => {
        answers.push(route.request().postDataJSON());
        await route.fulfill({ json: { data: { status: 'answered' } } });
      });
      await page.goto('/interactions');

      const card = page.getByTestId('interaction-card').filter({ hasText: 'מתי ואיך להתחיל?' });
      const small = card.getByRole('radio', { name: 'קטן' });
      const directions = await Promise.all(
        [card.getByText('מתי ואיך להתחיל?'), small, card.getByText('מועד')].map((drawn) =>
          drawn.evaluate((node) => getComputedStyle(node).direction),
        ),
      );
      expect(directions).toEqual(['rtl', 'rtl', 'rtl']);
      const [dot, name] = await Promise.all(
        [small, card.getByText('קטן')].map((drawn) =>
          drawn.evaluate((node) => node.getBoundingClientRect().x),
        ),
      );
      expect(dot).toBeGreaterThan(name ?? Infinity);

      await mkdir(OUT_DIR, { recursive: true });
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await card.getByLabel('מועד').fill('2026-08-05T09:30');
        await card.getByLabel('הערה').fill('בשעה 09:30, פריט 4');
        await card.getByRole('radio', { name: 'גדול — עד 20 פריטים' }).check();
        await card.getByRole('radio', { name: 'כן' }).check();
        await card.screenshot({ path: `${OUT_DIR}/form-right-to-left-${theme}.png` });
      }

      await card.getByRole('button', { name: 'שליחה' }).click();
      await expect
        .poll(() => answers)
        .toEqual([
          {
            answer: {
              size: 'l',
              agree: true,
              at: '2026-08-05T09:30:00+03:00',
              note: 'בשעה 09:30, פריט 4',
            },
          },
        ]);
    });
  });

  for (const { drawn, words, dir, rightToLeft } of [
    { drawn: 'left to right', words: ['one', 'two', 'three'], dir: '', rightToLeft: false },
    {
      drawn: 'right to left by its own text',
      words: ['אחת', 'שתיים', 'שלוש'],
      dir: '',
      rightToLeft: true,
    },
    {
      drawn: 'right to left on a right-to-left page',
      words: ['אחת', 'שתיים', 'שלוש'],
      dir: 'rtl',
      rightToLeft: true,
    },
  ]) {
    test(`the arrow keys move the way the eye reads chips drawn ${drawn}`, async ({ page }) => {
      const question = rightToLeft ? 'מה לבחור?' : 'What to pick?';
      await stubInbox(page, chipsPage(question, words));
      await page.goto('/interactions');
      await page.evaluate((value) => {
        document.documentElement.dir = value;
      }, dir);

      const card = page.getByTestId('interaction-card').filter({ hasText: question });
      const single = card.getByRole('radio');
      await expectArrowsFollowTheEye(page, single, rightToLeft);
      await expect(single.nth(rightToLeft ? 0 : 2)).toBeChecked();
      await expectArrowsFollowTheEye(page, card.locator('[aria-pressed]'), rightToLeft);
    });
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    test(`the arrow keys move the way the eye reads a side-by-side radio group on a ${dir} page`, async ({
      page,
    }) => {
      await stubInbox(page);
      await page.goto('/interactions');
      await page.evaluate((value) => {
        document.documentElement.dir = value;
      }, dir);

      const themes = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio');
      await expectArrowsFollowTheEye(page, themes, dir === 'rtl');
      await expect(themes.nth(dir === 'rtl' ? 0 : 2)).toBeChecked();
    });
  }

  test("a non-form question draws its answer control with the caller's platform-drawn text", async ({
    page,
  }) => {
    await stubInbox(page, LABELS_PAGE);
    await page.goto('/interactions');
    await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();

    // A `select` past five options draws a Select, and the caller's `wording.choice.label`
    // is both the field's label (the trigger's accessible name) and the placeholder it echoes
    // with a trailing ellipsis — in place of the surface's own "Choose an option"; its submit
    // button reads `wording.answer.submit`.
    const selectCard = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Which lane should we use?' });
    await expect(selectCard.getByRole('combobox', { name: 'Pick a lane' })).toBeVisible();
    await expect(selectCard.getByText('Pick a lane…')).toBeVisible();
    await expect(selectCard.getByRole('button', { name: 'Send pick' })).toBeVisible();
    await expect(selectCard.getByRole('button', { name: 'Submit' })).toHaveCount(0);

    // A `confirm` draws its affirmative button with `wording.answer.confirm` in place of the
    // surface's own "Yes", and its negative with `wording.answer.decline` in place of "No".
    const confirmCard = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Ready to proceed?' });
    await expect(confirmCard.getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect(confirmCard.getByRole('button', { name: 'Yes' })).toHaveCount(0);
    await expect(confirmCard.getByRole('button', { name: 'Not now' })).toBeVisible();
    await expect(confirmCard.getByRole('button', { name: 'No', exact: true })).toHaveCount(0);

    // A `text` question draws `wording.answer.reply_hint` as the reply input's placeholder
    // (the "Your answer" label stands) and `wording.answer.submit` on its button.
    const textCard = page.getByTestId('interaction-card').filter({ hasText: 'Any extra notes?' });
    await expect(textCard.getByLabel('Your answer')).toHaveAttribute(
      'placeholder',
      'Type your reply here',
    );
    await expect(textCard.getByRole('button', { name: 'Send answer' })).toBeVisible();
    await expect(textCard.getByRole('button', { name: 'Submit' })).toHaveCount(0);

    // An `external` link draws `wording.answer.open` as the open button's label, in place of
    // its default (the URL itself).
    const externalCard = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Review the external portal' });
    await expect(externalCard.getByRole('link', { name: 'Open portal' })).toBeVisible();

    // A page-less `form` draws its terminal button from `wording.form.submit` (in place of
    // the surface's own "Submit") and the select field's placeholder from
    // `wording.form.fields[name].choice_label` (in place of the default "Select…").
    const formCard = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Choose a lane and submit' });
    await expect(formCard.getByRole('button', { name: 'Send it' })).toBeVisible();
    await expect(formCard.getByRole('button', { name: 'Submit' })).toHaveCount(0);
    await expect(formCard.getByRole('combobox', { name: 'Lane' })).toContainText('Pick a lane');
  });

  test("a form field's caller sentence replaces the shape error, never the required message", async ({
    page,
  }) => {
    await stubInbox(page, INVALID_WORDING_PAGE);
    await page.goto('/interactions');
    await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();

    const formCard = page.getByTestId('interaction-card').filter({ hasText: 'Enter a code' });
    const code = formCard.getByRole('textbox', { name: 'Code' });
    const note = formCard.getByRole('textbox', { name: 'Note' });
    const submit = formCard.getByRole('button', { name: 'Submit' });

    // A missing required value keeps the required message, never the caller's sentence.
    await submit.click();
    await expect(code).toHaveAccessibleDescription('"code" is required');
    await expect(formCard.getByText('Use three capital letters')).toHaveCount(0);

    // A value of the wrong shape shows the caller's `wording.form.fields.code.invalid`
    // under the field; the field with no sentence keeps the surface's own word.
    await code.fill('abc');
    await note.fill('ABC');
    await submit.click();
    await expect(code).toHaveAccessibleDescription('Use three capital letters');
    await expect(note).toHaveAccessibleDescription('must match the required pattern');
  });

  test("a form field's caller required sentence replaces the required message", async ({
    page,
  }) => {
    await stubInbox(page, REQUIRED_WORDING_PAGE);
    await page.goto('/interactions');
    await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();

    const formCard = page.getByTestId('interaction-card').filter({ hasText: 'Enter a code' });
    const code = formCard.getByRole('textbox', { name: 'Code' });

    // A missing required value shows the caller's `wording.form.fields.code.required`.
    await formCard.getByRole('button', { name: 'Submit' }).click();
    await expect(code).toHaveAccessibleDescription('Enter the code first');
    await expect(formCard.getByText('"code" is required')).toHaveCount(0);
  });

  /** One pending form ask with a range whose two `date` ends each have a `timeOf` time, the
   * times declared after both dates. */
  const TIMED_RANGE_PAGE = {
    data: {
      items: [
        {
          interaction_id: 'tr-1',
          group_id: 'tr-1',
          sensitive: false,
          answer_format: 'form',
          question: 'Pick the dates and times',
          created_at: '2026-08-01T00:00:00.000Z',
          timeout_at: '2026-08-09T00:00:00.000Z',
          format_payload: {
            schema: {
              type: 'object',
              properties: {
                start: { type: 'string', format: 'date', title: 'From' },
                end: { type: 'string', format: 'date', title: 'To', rangeStart: 'start' },
                start_time: { type: 'string', format: 'time', title: 'From time', timeOf: 'start' },
                end_time: { type: 'string', format: 'time', title: 'To time', timeOf: 'end' },
              },
              required: ['start', 'end'],
            },
          },
        },
      ],
      total: 1,
      page_size: 50,
      next_cursor: null,
      truncated: false,
    },
  };

  /** Fill the timed range with the same date and an end time before the start time. */
  async function fillEarlierEndTime(card: ReturnType<Page['getByTestId']>): Promise<void> {
    await card.getByLabel('From', { exact: true }).fill('2026-05-01');
    await card.getByLabel('To', { exact: true }).fill('2026-05-01');
    await card.getByLabel('From time', { exact: true }).fill('10:00');
    await card.getByLabel('To time', { exact: true }).fill('09:00');
  }

  test('a timed range draws each time under its date in the range group and stops an earlier end time', async ({
    page,
  }) => {
    await stubInbox(page, TIMED_RANGE_PAGE);
    const answers: unknown[] = [];
    await page.route(
      (url) => url.pathname === '/api/interactions/tr-1/answer',
      async (route) => {
        answers.push(route.request().postDataJSON());
        await route.fulfill({
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ data: { interaction_id: 'tr-1', status: 'answered' } }),
        });
      },
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/interactions');

    const card = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Pick the dates and times' });
    await expect(card).toBeVisible();

    // ONE range group holds all four controls, each end's time right after its date, whatever
    // order the schema declares them in.
    const range = card.getByRole('group', { name: 'From – To' });
    await expect(range).toBeVisible();
    const drawn = await range
      .locator('input')
      .evaluateAll((els) =>
        (els as HTMLInputElement[]).map((el) => [el.type, el.labels?.[0]?.textContent.trim()]),
      );
    expect(drawn).toEqual([
      ['date', 'From'],
      ['time', 'From time'],
      ['date', 'To'],
      ['time', 'To time'],
    ]);

    // The same date with an earlier end time is held back, the sentence under the end time.
    const endTime = card.getByLabel('To time', { exact: true });
    const submit = card.getByRole('button', { name: 'Submit' });
    await fillEarlierEndTime(card);
    await submit.click();
    await expect(endTime).toHaveAccessibleDescription('must be on or after the start time');
    expect(answers).toEqual([]);

    // Both themes, each a genuine first paint (see the form preview test for why a reload).
    await mkdir(OUT_DIR, { recursive: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await card.screenshot({ path: `${OUT_DIR}/form-range-times-light.png` });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(card).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await fillEarlierEndTime(card);
    await submit.click();
    await expect(endTime).toHaveAccessibleDescription('must be on or after the start time');
    await card.screenshot({ path: `${OUT_DIR}/form-range-times-dark.png` });

    // A later end time sends the four strings as entered.
    await endTime.fill('11:30');
    await submit.click();
    await expect
      .poll(() => answers)
      .toEqual([
        {
          answer: {
            start: '2026-05-01',
            end: '2026-05-01',
            start_time: '10:00',
            end_time: '11:30',
          },
        },
      ]);
  });

  /** Where the slot's picture loads from; the stub below serves it. */
  const SLOT_PICTURE_URL = 'https://images.example.test/chart.png';

  /** One pending form whose `look` change fires a reaction; its page shows one image block
   * with a `slot` and no source of its own, so it starts as its alt text. */
  const SLOT_IMAGE_PAGE = {
    data: {
      items: [
        {
          interaction_id: 'slot-image-1',
          group_id: 'slot-image-1',
          sensitive: false,
          answer_format: 'form',
          question: 'Pick a look',
          created_at: '2026-08-01T00:00:00.000Z',
          timeout_at: '2026-08-09T00:00:00.000Z',
          format_payload: {
            schema: {
              type: 'object',
              properties: { look: { type: 'string', enum: ['picture', 'none', 'refused'] } },
            },
            pages: [
              {
                title: 'Look',
                elements: [
                  { kind: 'image', slot: 'chart', alt: 'Chart' },
                  { kind: 'field', name: 'look' },
                ],
              },
            ],
            reactions: { field_changed: ['look'] },
          },
        },
      ],
      total: 1,
      page_size: 50,
      next_cursor: null,
      truncated: false,
    },
  };

  /** The slot value the reaction door returns per chosen `look`. */
  const SLOT_VALUE_BY_LOOK: Readonly<Record<string, string | null>> = {
    picture: SLOT_PICTURE_URL,
    none: null,
    refused: 'http://images.example.test/chart.png',
  };

  /** Choose `look` and wait until the slot draws the loaded picture. */
  async function drawSlotPicture(card: ReturnType<Page['getByTestId']>): Promise<void> {
    await card.getByRole('radio', { name: 'picture' }).click();
    const picture = card.getByTestId('form-slot-chart').getByRole('img', { name: 'Chart' });
    await expect(picture).toHaveAttribute('src', SLOT_PICTURE_URL);
    await expect
      .poll(() => picture.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBe(240);
  }

  test("a reaction's value draws in an image slot, clears to the alt text on null, and is not drawn when the image gate refuses it", async ({
    page,
  }) => {
    await stubInbox(page, SLOT_IMAGE_PAGE);
    await page.route(
      (url) => url.pathname === '/api/interactions/slot-image-1/react',
      async (route) => {
        const body = route.request().postDataJSON() as { values: { look?: string } };
        const look = body.values.look ?? '';
        await route.fulfill({
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            data: {
              interaction_id: 'slot-image-1',
              update: { display: { chart: SLOT_VALUE_BY_LOOK[look] ?? null } },
            },
          }),
        });
      },
    );
    await page.route(
      (url) => url.href === SLOT_PICTURE_URL,
      async (route) => {
        await route.fulfill({ contentType: 'image/png', body: placeholderPng(240, 150) });
      },
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/interactions');

    const card = page.getByTestId('interaction-card').filter({ hasText: 'Pick a look' });
    const slot = card.getByTestId('form-slot-chart');
    await expect(slot).toHaveText('Chart');
    await expect(slot.getByRole('img')).toHaveCount(0);

    // A safe source is drawn in the slot.
    await drawSlotPicture(card);
    await mkdir(OUT_DIR, { recursive: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await card.screenshot({ path: `${OUT_DIR}/form-slot-image-light.png` });

    // A null value returns the block's alt text.
    await card.getByRole('radio', { name: 'none' }).click();
    await expect(slot.getByRole('img')).toHaveCount(0);
    await expect(slot).toHaveText('Chart');

    // A source the image gate refuses is not drawn: its loud notice stands in its place.
    await card.getByRole('radio', { name: 'refused' }).click();
    await expect(slot.getByRole('alert')).toContainText('Blocked image');
    await expect(slot.getByRole('img')).toHaveCount(0);

    // The dark shot, a genuine first paint (see the form preview test for why a reload).
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(card).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await drawSlotPicture(card);
    await card.screenshot({ path: `${OUT_DIR}/form-slot-image-dark.png` });
  });

  /** One pending form whose `plan` change fires a reaction that clears `seats` (required) and
   * `note` (optional) with a `null` value each. */
  const CLEARING_REACTION_PAGE = {
    data: {
      items: [
        {
          interaction_id: 'clear-react-1',
          group_id: 'clear-react-1',
          sensitive: false,
          answer_format: 'form',
          question: 'Pick a plan',
          created_at: '2026-08-01T00:00:00.000Z',
          timeout_at: '2026-08-09T00:00:00.000Z',
          format_payload: {
            schema: {
              type: 'object',
              properties: {
                plan: { type: 'string', enum: ['basic', 'pro'] },
                seats: { type: 'integer' },
                note: { type: 'string' },
              },
              required: ['seats'],
            },
            reactions: { field_changed: ['plan'] },
          },
        },
      ],
      total: 1,
      page_size: 50,
      next_cursor: null,
      truncated: false,
    },
  };

  test('a reaction that returns null for a field clears it: the control empties, a required one is held back, and the answer carries no cleared key', async ({
    page,
  }) => {
    await stubInbox(page, CLEARING_REACTION_PAGE);
    await page.route(
      (url) => url.pathname === '/api/interactions/clear-react-1/react',
      async (route) => {
        await route.fulfill({
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            data: {
              interaction_id: 'clear-react-1',
              update: { values: { seats: null, note: null } },
            },
          }),
        });
      },
    );
    const answers: unknown[] = [];
    await page.route(
      (url) => url.pathname === '/api/interactions/clear-react-1/answer',
      async (route) => {
        answers.push(route.request().postDataJSON());
        await route.fulfill({
          status: 200,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ data: { interaction_id: 'clear-react-1', status: 'answered' } }),
        });
      },
    );
    await page.goto('/interactions');

    const card = page.getByTestId('interaction-card').filter({ hasText: 'Pick a plan' });
    const seats = card.getByLabel('seats', { exact: true });
    const note = card.getByLabel('note', { exact: true });
    await seats.fill('4');
    await note.fill('hello');

    // The reaction nulls both fields: each control shows its empty state.
    await card.getByRole('radio', { name: 'pro' }).click();
    await expect(seats).toHaveValue('');
    await expect(note).toHaveValue('');

    // The cleared required field is held back with its required sentence.
    const submit = card.getByRole('button', { name: 'Submit' });
    await submit.click();
    await expect(card.getByText('"seats" is required')).toBeVisible();
    expect(answers).toEqual([]);

    // Filled again, the answer carries it and no key for the cleared optional field.
    await seats.fill('2');
    await submit.click();
    await expect.poll(() => answers).toEqual([{ answer: { plan: 'pro', seats: 2 } }]);
  });
});
