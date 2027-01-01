/**
 * The Presets screen: the presets and the env key its seed writes. The create dialog is never
 * submitted.
 *
 * - presets — the Presets list (`GET /api/presets`): the two seeded `studio_demo_echo` presets
 *   and the seeded saved model call, the master pane rendered full-width (no selection). The
 *   version detail is NOT shot — its version panel stamps a server `created_at` that would churn
 *   every run.
 * - preset-kwargs-{fields,json} — the create-preset dialog's fixed-kwargs editor, in its fields
 *   view and its raw JSON view.
 * - preset-model-call — the create-preset dialog authoring a saved model call: the base tool
 *   `model_call`, its instructions, tools and step bound as the fixed kwargs.
 * - preset-maps — the create-preset dialog after authoring an input schema, an input map and an
 *   output map.
 * - preset-state-updates — the create-preset dialog's state binding: one template update on the
 *   seeded `notes` state set to apply on the reply's delivery outcome (its Applies field), its
 *   adapter mapping and op id, via a forced update program on the attached `preferences` template
 *   in `GET /api/states/notes/attachments`.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { fitInDialogBody } from '../shared/form-acts.mjs';

/**
 * Open the create-preset dialog and author three fixed kwargs on the fields editor: a
 * text row, a number row, and a secret-reference row picking a seeded env key. Returns
 * the dialog locator. Shared by both preset-kwargs frames (fields + JSON view).
 *
 * The base tool is `studio_demo_form`, whose params (name/count/mood) are the row keys —
 * a preset's kwargs must name real base-tool params. The secret-reference row picks
 * `SERVICE_API_TOKEN`, the env key the seed writes.
 *
 * @param {Page} page
 */
async function authorPresetKwargs(page) {
  await page.getByRole('button', { name: 'Create preset' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('daily_digest');
  await dialog.getByRole('textbox', { name: /Description/ }).fill('Posts the daily digest.');
  await dialog.getByRole('combobox', { name: /Base tool/ }).click();
  await page.getByRole('option', { name: 'studio_demo_form' }).first().click();

  // A text row.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('name');
  await dialog.getByLabel('Value', { exact: true }).last().fill('Ada');

  // A number row.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('count');
  await dialog.getByRole('combobox', { name: 'Type' }).last().click();
  await page.getByRole('option', { name: 'Number' }).click();
  await dialog.getByLabel('Value', { exact: true }).last().fill('3');

  // A secret-reference row picking the seeded env key.
  await dialog.getByRole('button', { name: 'Add kwarg' }).click();
  await dialog.getByLabel('Key', { exact: true }).last().fill('mood');
  await dialog.getByRole('combobox', { name: 'Type' }).last().click();
  await page.getByRole('option', { name: 'Secret reference' }).click();
  await dialog.getByRole('combobox', { name: 'Secret reference' }).click();
  await page.getByRole('option', { name: 'SERVICE_API_TOKEN' }).click();
  // The committed key renders as a chip ("Change reference" replaces the picker).
  await dialog.getByRole('button', { name: 'Change reference' }).waitFor({ state: 'visible' });
  return dialog;
}

/**
 * Scroll the fixed-kwargs field to the top of the dialog so the shot frames the whole
 * editor — the "Fixed kwargs" label first, then the description, the Fields/JSON switch
 * and the rows — rather than the base-picker above it, regardless of the boot.
 *
 * @param {Page} page
 */
async function frameKwargsEditor(page) {
  await page
    .getByRole('dialog')
    .getByText('Fixed kwargs', { exact: true })
    .first()
    .evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
    });
}

// The demo's attached `preferences` template declares no update program, so the `notes` state's
// attachments are fetched live and answered with one added to it: `set_locale`, which writes the
// template's `locale` from its `locale` input. The binding editor offers it as an update source;
// it may apply on the reply's delivery outcome because it declares the `status` input the
// platform sets then.
const SET_LOCALE = {
  name: 'set_locale',
  purpose: 'update',
  description: 'set the display locale',
  params: ['locale', 'status'],
  writes: [['locale']],
};

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The Presets screen's list — the two seeded `studio_demo_echo` presets (name +
    // fixed `message`) and the seeded saved model call, rendered by the presets router the
    // docs-demo manifest mounts. With NO `?preset=` selection the list is the FULL-WIDTH
    // master pane; the detail is deliberately not shot because its version-history panel renders each version's
    // server-stamped `created_at` (a per-run churn). The list columns (Name, Base tool,
    // Description, Active version, Tags, Extensions) carry no timestamps, so this shot is
    // deterministic — NO `nondeterministic` flag. Waits on the first seeded name link,
    // and the action requires the others so the frame is always the full seeded table.
    name: 'presets',
    path: '/presets',
    wait: 'a[aria-label="Open preset morning_greeting"]',
    action: async (page) => {
      for (const name of ['shift_handover', 'status_summary']) {
        await page
          .getByRole('link', { name: `Open preset ${name}` })
          .waitFor({ state: 'visible', timeout: 8000 });
      }
    },
  },
  {
    // The create-preset dialog's fixed-kwargs editor in its FIELDS view: a text row, a
    // number row, and a secret-reference row showing the committed env-key chip.
    name: 'preset-kwargs-fields',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await authorPresetKwargs(page);
      await frameKwargsEditor(page);
    },
  },
  {
    // The same authored kwargs, shown in the raw JSON view — the escape hatch for the
    // non-scalar values the rows do not edit inline.
    name: 'preset-kwargs-json',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      const dialog = await authorPresetKwargs(page);
      await dialog.getByRole('button', { name: 'JSON' }).click();
      await dialog.getByLabel('Fixed kwargs JSON').waitFor({ state: 'visible', timeout: 8000 });
      await frameKwargsEditor(page);
    },
  },
  {
    // The create-preset dialog authoring a saved model call, from its Base tool to its fixed
    // kwargs in the JSON view. The kwargs description lists the model call's inputs once its
    // schema is read. Nothing is submitted, so no model is called.
    name: 'preset-model-call',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('release_brief');
      await dialog
        .getByRole('textbox', { name: /Description/ })
        .fill('Writes a short brief of a release.');
      const baseTool = dialog.getByRole('combobox', { name: /Base tool/ });
      await baseTool.click();
      await page.getByRole('option', { name: 'model_call', exact: true }).click();
      await dialog
        .getByText('Base tool inputs: input, instructions, tools', { exact: false })
        .waitFor({ state: 'visible', timeout: 8000 });
      await dialog.getByRole('button', { name: 'JSON', exact: true }).click();
      const kwargs = dialog.getByRole('textbox', { name: 'Fixed kwargs JSON' });
      await kwargs.fill(
        [
          '{',
          '  "instructions": {',
          '    "content": "Write a brief of the release notes you are given."',
          '  },',
          '  "tools": ["studio_demo_echo"],',
          '  "max_steps": 5',
          '}',
        ].join('\n'),
      );
      await kwargs.blur();
      await page.mouse.move(0, 0);
      await fitInDialogBody(page, dialog.getByText('Base tool', { exact: true }), kwargs);
    },
  },
  {
    // The create-preset dialog after authoring the preset's input and output: an input
    // schema for what callers send, the input map that turns that input into the base
    // tool's arguments, and the output map that reshapes the tool's result. The section
    // runs from the Input schema label to the Output map; the viewport grows to hold it
    // whole and the Input schema field is scrolled to the dialog's top. Nothing is
    // submitted, so no backend state is touched.
    name: 'preset-maps',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('greet_visitor');
      await dialog.getByRole('textbox', { name: /Description/ }).fill('Greets a visitor by name.');
      await dialog.getByRole('combobox', { name: /Base tool/ }).click();
      await page.getByRole('option', { name: 'studio_demo_form' }).first().click();
      // Laid out by hand to fit the editor's ten rows, so the whole schema shows.
      await dialog
        .getByLabel('Input schema JSON')
        .fill(
          [
            '{',
            '  "type": "object",',
            '  "properties": {',
            '    "who": { "type": "string", "description": "Who to greet." }',
            '  },',
            '  "required": ["who"],',
            '  "additionalProperties": false',
            '}',
          ].join('\n'),
        );
      await dialog
        .getByTestId('binding-jq-input-map')
        .getByRole('textbox')
        .first()
        .fill('{name: .who, mood: "cheerful"}');
      const outputMap = dialog.getByTestId('binding-jq-output-map');
      await outputMap.getByRole('textbox').first().fill('{text: .greeting}');
      await outputMap.getByRole('textbox').first().blur();
      await page.mouse.move(0, 0);
      await fitInDialogBody(page, dialog.getByTestId('create-preset-input-schema'), outputMap);
    },
  },
  {
    // The create-preset dialog's state binding with one update: the forced `set_locale` update
    // template jq above on the seeded `notes` state, its Applies field set to the reply's delivery
    // outcome with the line that it applies only on a conversation turn, its adapter mapping (the
    // `locale` row, and `status` read-only as the platform sets it) and op id. The Updates group is
    // captured whole, fitted inside the dialog's scrolling body so its header covers none of it.
    // Nothing is submitted, so no backend state is touched.
    name: 'preset-state-updates',
    path: '/presets',
    wait: 'button:has-text("Create preset")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/states/notes/attachments',
        async (route) => {
          const response = await route.fetch();
          /** @type {{ data: { template: string, attached: { programs: object[] } }[] }} */
          const body = await response.json();
          const data = body.data.map((row) =>
            row.template === 'preferences'
              ? {
                  ...row,
                  attached: { ...row.attached, programs: [...row.attached.programs, SET_LOCALE] },
                }
              : row,
          );
          await route.fulfill({ response, json: { ...body, data } });
        },
      );
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Create preset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Name' }).fill('remember_locale');
      await dialog.getByRole('combobox', { name: /Base tool/ }).click();
      await page.getByRole('option', { name: 'studio_demo_form' }).first().click();
      await dialog.getByRole('button', { name: 'Bind state (optional)' }).click();
      await dialog.getByRole('button', { name: 'Attach a state' }).click();
      await dialog.getByRole('combobox', { name: 'State' }).click();
      await page.getByRole('option', { name: 'notes', exact: true }).click();
      await dialog.getByRole('checkbox', { name: 'preferences' }).click();
      await dialog.getByRole('button', { name: 'Add update' }).click();
      await dialog.getByRole('combobox', { name: 'Applies' }).click();
      await page.getByRole('option', { name: "On the reply's delivery outcome" }).click();
      await dialog.getByTestId('adapter-platform-status').waitFor();
      await page.mouse.move(0, 0);
      const updates = dialog.getByRole('group', { name: 'Updates' });
      await fitInDialogBody(page, updates, updates);
    },
    frame: (page) => page.getByRole('dialog').getByRole('group', { name: 'Updates' }),
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
