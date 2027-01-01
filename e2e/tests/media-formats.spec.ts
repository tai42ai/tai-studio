/**
 * The Media formats page against the LIVE boot skeleton: the two lists of conversions, the places
 * that convert files with the dialog that sets their lines, and what a member who is no
 * administrator sees and may do. The conversions name the platform's document reader and the
 * fixture tools the boot loads; no file is converted.
 *
 * The members sign in with real keys of principals the suite makes, so what the page offers them
 * is what the server admits.
 */
import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { withBootApi } from './boot-api';
import {
  EXECUTION_KEY_ID,
  gone,
  ok,
  openPlaceLines,
  pickFormat,
  pickTool,
  seedCredential,
} from './helpers';
import {
  conversionsOf,
  createAgent,
  createFilePreset,
  createReaderPreset,
  createRoute,
  dataOf,
  declareMyPdfToText,
  deleteAgent,
  deletePreset,
  deleteRoute,
  fresh,
  keepingConversions,
  linesOf,
  type Member,
  PDF,
  setPdfToText,
  storedRoute,
  TEXT,
  withMember,
  withoutConversions,
  withRoutesRole,
} from './media-formats-fixtures';

/** What does PDF to Text for everyone on a new deployment. */
const PLATFORM_READER = 'document_link_to_text';
const READER = 'e2e_convert_to_text';
/** A second tool of one string argument. */
const OTHER_READER = 'e2e_convert_counted';
/** A tool of two string arguments, `document` and `query`. */
const QUERY_READER = 'e2e_convert_with_query';

const PDF_LINE = { from_format: PDF, to_format: TEXT };

type List = 'everyone' | 'own';

const ADD_TITLE: Record<List, string> = {
  everyone: 'Add conversion for everyone',
  own: 'Add your own conversion',
};

const card = (page: Page, list: List): Locator => page.getByTestId(`conversions-${list}`);

/** The row of `tool` for `from` in the list's table. */
function conversionRow(page: Page, list: List, from: string, tool: string): Locator {
  const cell = (name: string): Locator => page.getByRole('cell', { name, exact: true });
  return card(page, list)
    .getByRole('row')
    .filter({ has: cell(from) })
    .filter({ has: cell(tool) });
}

/** The row of the place `name`, the table narrowed to it. */
async function placeRow(page: Page, name: string): Promise<Locator> {
  await page.getByRole('searchbox', { name: 'Filter by name' }).fill(name);
  return page
    .getByRole('table', { name: 'Where files are converted' })
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name, exact: true }) });
}

async function openPage(page: Page, key?: string): Promise<void> {
  await seedCredential(page, key);
  await page.goto('/media-formats');
  await expect(page.getByRole('heading', { level: 1, name: 'Media formats' })).toBeVisible();
}

/** Sign in as the member and come to the page through the navigation. */
async function findPage(page: Page, { key }: Member): Promise<void> {
  await seedCredential(page, key);
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Media formats', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Media formats' })).toBeVisible();
}

async function openAdd(page: Page, list: List): Promise<Locator> {
  await card(page, list).getByRole('button', { name: 'Add conversion', exact: true }).click();
  return page.getByRole('dialog', { name: ADD_TITLE[list] });
}

/** Fill the add dialog of `list` with `tool` and the pair, and leave it open. */
async function fillAdd(page: Page, list: List, tool: string, from: string): Promise<Locator> {
  const dialog = await openAdd(page, list);
  await pickTool(page, dialog, tool);
  await pickFormat(page, dialog, 'From', from);
  await pickFormat(page, dialog, 'To', 'Text');
  return dialog;
}

async function submitAdd(dialog: Locator): Promise<void> {
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
}

/** Remove `tool` for `pair` from the list, the confirm reading `consequence`. */
async function removeOnPage(
  page: Page,
  list: List,
  tool: string,
  pair: string,
  consequence: string,
): Promise<void> {
  await card(page, list)
    .getByRole('button', { name: `Remove ${tool} for ${pair}`, exact: true })
    .click();
  const confirm = page.getByRole('dialog', { name: 'Remove conversion' });
  await expect(confirm.getByText(`Remove ${tool} for ${pair}?`, { exact: true })).toBeVisible();
  await expect(confirm.getByText(consequence, { exact: true })).toBeVisible();
  await confirm.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(confirm).toHaveCount(0);
}

/** Give the place PDF to Text from its dialog, as its one new line. */
async function addPdfLine(page: Page, name: string): Promise<void> {
  await placeRow(page, name);
  const dialog = await openPlaceLines(page, name);
  await dialog.getByRole('button', { name: 'Add line', exact: true }).click();
  await pickFormat(page, dialog, 'Line 1, from', 'PDF');
  await expect(dialog.getByRole('combobox', { name: 'Line 1, to' })).toHaveText('Text');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('media-formats-announcer')).toHaveText(
    `${name} now converts PDF to Text`,
  );
}

const served = needs('kind:identity', 'kind:versioning', 'mutable', 'probe-tools');
const routed = needs('kind:studio_plugins:reference_plugin', 'setting:conversations');

test.describe('the Media formats page', { tag: served }, () => {
  test.describe('the conversions', () => {
    test('a second tool of a pair waits for Make default, and the first follows a removed default', async ({
      page,
    }) => {
      await withBootApi((api) =>
        keepingConversions(api, async () => {
          await openPage(page);
          await submitAdd(await fillAdd(page, 'everyone', READER, 'PNG image'));
          const first = conversionRow(page, 'everyone', 'PNG image', READER);
          await expect(first).toBeFocused();

          const dialog = await fillAdd(page, 'everyone', OTHER_READER, 'PNG image');
          await expect(
            dialog.getByText(`PNG image to Text is done by ${READER} today.`),
          ).toBeVisible();
          await expect(
            dialog.getByRole('checkbox', { name: `Use ${OTHER_READER} instead` }),
          ).not.toBeChecked();
          await submitAdd(dialog);
          const second = conversionRow(page, 'everyone', 'PNG image', OTHER_READER);
          await expect(first.getByText('Default', { exact: true })).toBeVisible();

          await second
            .getByRole('button', { name: `Make default: ${OTHER_READER} for PNG image to Text` })
            .click();
          await expect(second.getByText('Default', { exact: true })).toBeVisible();
          await expect(first.getByRole('button', { name: /^Make default: / })).toBeVisible();

          await removeOnPage(
            page,
            'everyone',
            OTHER_READER,
            'PNG image to Text',
            `${READER} becomes the default.`,
          );
          await expect(second).toHaveCount(0);
          const left = (await conversionsOf(api)).filter(
            ({ owner, from_format }) => owner === null && from_format === 'image/png',
          );
          expect(left).toMatchObject([{ tool: READER, is_default: true }]);
        }),
      );
    });

    test("a private preset is refused for everyone and taken in one's own list", async ({
      page,
    }) => {
      const preset = fresh('acme_reader_');
      await withBootApi(async (api) => {
        try {
          await createReaderPreset(api, preset);
          await keepingConversions(api, async () => {
            await openPage(page);
            const dialog = await fillAdd(page, 'everyone', preset, 'PNG image');
            await submitAdd(dialog);
            await expect(
              dialog.getByRole('combobox', { name: 'Tool', exact: true }),
            ).toHaveAccessibleDescription(
              new RegExp(`Share ${preset} with everyone first: this conversion is for everyone\\.`),
            );
            await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

            await submitAdd(await fillAdd(page, 'own', preset, 'PNG image'));
            await expect(conversionRow(page, 'own', 'PNG image', preset)).toBeVisible();
            await expect(conversionRow(page, 'everyone', 'PNG image', preset)).toHaveCount(0);
          });
        } finally {
          await deletePreset(api, preset);
        }
      });
    });
  });

  test.describe('the places', { tag: routed }, () => {
    /** Run `work` with a new route of the boot key's owner. */
    const withRoute = (
      work: (api: APIRequestContext, route: string) => Promise<void>,
      door?: Readonly<Record<string, string>>,
    ): Promise<void> =>
      withBootApi((api) =>
        keepingConversions(api, async () => {
          const route = fresh('relay-line-');
          try {
            await createRoute(api, route, door === undefined ? {} : { door });
            await work(api, route);
          } finally {
            await deleteRoute(api, route);
          }
        }),
      );

    test("a tool of one's own takes the pair over, and the one for everyone comes back", async ({
      page,
    }) => {
      await withRoute(async (api, route) => {
        await setPdfToText(api, 'routes', route);
        await openPage(page);
        const row = await placeRow(page, route);
        await expect(row).toContainText(`PDF to Text · ${PLATFORM_READER}`);

        const dialog = await fillAdd(page, 'own', READER, 'PDF');
        await expect(
          dialog.getByText(
            `For everyone, PDF to Text is done by ${PLATFORM_READER}. Your routes, agent templates and presets will use ${READER} instead.`,
          ),
        ).toBeVisible();
        await submitAdd(dialog);
        await expect(row).toContainText(`PDF to Text · ${READER}`);

        await removeOnPage(
          page,
          'own',
          READER,
          'PDF to Text',
          `Your routes, agent templates and presets will use ${PLATFORM_READER}, as for everyone.`,
        );
        await expect(row).toContainText(`PDF to Text · ${PLATFORM_READER}`);
      });
    });

    test('the boxes list the formats by group, and To is filled where From leads to one', async ({
      page,
    }) => {
      await withRoute(async (_api, route) => {
        await openPage(page);
        const inGroup = (group: string, format: string): Locator =>
          page
            .getByRole('group', { name: group, exact: true })
            .getByRole('option', { name: format, exact: true });

        const add = await openAdd(page, 'everyone');
        await add.getByRole('combobox', { name: 'From', exact: true }).click();
        for (const [group, format] of [
          ['Documents', 'PDF'],
          ['Images', 'PNG image'],
          ['Audio', 'OGG audio'],
          ['Video', 'MP4 video'],
        ] as const) {
          await expect(inGroup(group, format)).toHaveCount(1);
        }
        await page.keyboard.press('Escape');
        await add.getByRole('combobox', { name: 'To', exact: true }).click();
        await expect(page.getByRole('option').first()).toHaveText('Text');
        await page.keyboard.press('Escape');
        await add.getByRole('button', { name: 'Cancel', exact: true }).click();

        await placeRow(page, route);
        const lines = await openPlaceLines(page, route);
        await lines.getByRole('button', { name: 'Add line', exact: true }).click();
        const from = lines.getByRole('combobox', { name: 'Line 1, from', exact: true });
        await expect(from).toBeFocused();
        await from.click();
        await expect(inGroup('Documents', 'PDF')).toBeVisible();
        await inGroup('Documents', 'PDF').click();
        const to = lines.getByRole('combobox', { name: 'Line 1, to', exact: true });
        await expect(to).toHaveText('Text');
        await to.click();
        await expect(inGroup('Documents', 'Text')).toBeVisible();
      });
    });

    test.describe('', { tag: needs('setting:scripted-agent-kind') }, () => {
      test('the lines of a place of each kind are saved and read back', async ({ page }) => {
        const agent = fresh('e2e-reader-');
        const preset = fresh('acme_digest_');
        await withRoute(async (api, route) => {
          try {
            await createAgent(api, agent);
            await createFilePreset(api, preset);
            await openPage(page);
            for (const name of [route, agent, preset]) await addPdfLine(page, name);

            await page.reload();
            for (const [name, kind] of [
              [route, 'Route'],
              [agent, 'Agent template'],
              [preset, 'Preset'],
            ] as const) {
              const row = await placeRow(page, name);
              await expect(row.getByRole('cell', { name: kind, exact: true })).toBeVisible();
              await expect(row.getByRole('cell', { name: 'You', exact: true })).toBeVisible();
              await expect(row).toContainText(`PDF to Text · ${PLATFORM_READER}`);
            }
            const { version } = await dataOf<{ version: number }>(api, `/api/agents/${agent}`);
            expect(version).toBe(2);
            const { active_version } = await dataOf<{ active_version: number }>(
              api,
              `/api/presets/${preset}`,
            );
            expect(active_version).toBe(2);
          } finally {
            await deletePreset(api, preset);
            await deleteAgent(api, agent);
          }
        });
      });
    });

    test.describe(
      '',
      { tag: needs('kind:backend:rq', 'setting:hooks', 'setting:schedule-task-extension') },
      () => {
        test('a schedule and a hook are not listed, and the note says why', async ({ page }) => {
          const name = fresh('e2e-unlisted-');
          await withRoute(async (api) => {
            const target = {
              target_kind: 'tool',
              target_name: 'studio_demo_echo',
              runs_as: EXECUTION_KEY_ID,
            };
            try {
              await ok(
                await api.post('/api/schedules', {
                  data: {
                    ...target,
                    schedule_name: name,
                    tool_kwargs: { message: 'tick' },
                    cadence: {
                      kind: 'crontab',
                      minute: '0',
                      hour: '2',
                      day_of_month: '*',
                      month_of_year: '*',
                      day_of_week: '*',
                    },
                  },
                }),
                `create schedule ${name}`,
              );
              await ok(
                await api.post('/api/hooks', { data: { ...target, name, topic: name } }),
                `register hook ${name}`,
              );
              await openPage(page);
              await expect(page.getByText(/^Schedules and hooks are not listed: /)).toBeVisible();
              await page.getByRole('searchbox', { name: 'Filter by name' }).fill(name);
              await expect(page.getByText('No matches', { exact: true })).toBeVisible();
            } finally {
              await gone(await api.delete(`/api/hooks/${name}`), `delete hook ${name}`);
              await gone(await api.delete(`/api/schedules/${name}`), `delete schedule ${name}`);
            }
          });
        });
      },
    );

    test("a preset made with the form's own examples is listed", async ({ page }) => {
      const preset = fresh('acme_echo_');
      /** The part of the form's help that `pattern` captures. */
      const example = async (dialog: Locator, about: RegExp, pattern: RegExp): Promise<string> => {
        const help = await dialog.getByText(about).first().textContent();
        const shown = pattern.exec(help ?? '')?.[1];
        if (shown === undefined) throw new Error(`the help shows no example: ${String(help)}`);
        return shown;
      };
      await withBootApi(async (api) => {
        try {
          await seedCredential(page);
          await page.goto('/presets');
          await page.getByRole('button', { name: 'Create preset' }).click();
          const dialog = page.getByRole('dialog', { name: 'Create preset' });
          await dialog.getByRole('textbox', { name: 'Name' }).fill(preset);
          await dialog.getByRole('textbox', { name: /Description/ }).fill('Repeats a file.');
          await dialog.getByRole('combobox', { name: /Base tool/ }).click();
          await page.getByRole('option', { name: /(^|\()studio_demo_echo\)?$/ }).click();
          await dialog
            .getByLabel('Input schema JSON')
            .fill(await example(dialog, /To mark an input as a file/, /for example (\{.*\})\.$/));
          const map = await example(
            dialog,
            /\$converted holds/,
            /(\{text: [^}]*\}) gives the tool/,
          );
          await dialog
            .getByRole('textbox', { name: 'Input map', exact: true })
            .fill(map.replace('{text:', '{message:'));
          await dialog.getByRole('button', { name: 'Create preset' }).click();
          await expect(dialog).toHaveCount(0);

          await expect(async () => {
            await page.goto('/media-formats');
            const row = await placeRow(page, preset);
            await expect(row.getByRole('cell', { name: 'Preset', exact: true })).toBeVisible({
              timeout: 5_000,
            });
            await expect(row.getByRole('cell', { name: 'none', exact: true })).toBeVisible();
          }).toPass({ timeout: 60_000 });
        } finally {
          await deletePreset(api, preset);
        }
      });
    });

    test('a place cannot be given a line while there is no conversion', async ({ page }) => {
      await withRoute((api, route) =>
        withoutConversions(api, async () => {
          await openPage(page);
          await placeRow(page, route);
          const dialog = await openPlaceLines(page, route);
          await expect(
            dialog.getByText('No conversion is ready to use. Add one on this page first.'),
          ).toBeVisible();
          await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
        }),
      );
    });

    test('a route saved from its own form keeps its lines', async ({ page }) => {
      await withRoute(async (api, route) => {
        await setPdfToText(api, 'routes', route);
        await seedCredential(page);
        await page.goto('/conversations');
        await page.getByRole('button', { name: `Edit route ${route}`, exact: true }).click();
        const saved = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === `/api/conversations/${route}`,
        );
        await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
        expect((await saved).status()).toBe(200);
        expect(await linesOf(api, 'routes', route)).toEqual([PDF_LINE]);
      });
    });

    for (const [label, door] of [
      ["a vendor channel's route", { door: 'channel:synthetic', our_identity: fresh('relay-') }],
      ['an API route with a callback URL', undefined],
    ] as const) {
      test(`${label} gets its lines with nothing else changed`, async ({ page }) => {
        await withRoute(async (api, route) => {
          const before = await storedRoute(api, route);
          await openPage(page);
          await addPdfLine(page, route);
          expect(await storedRoute(api, route)).toEqual({ ...before, conversions: [PDF_LINE] });
        }, door);
      });
    }
  });

  test.describe('a member who is no administrator', { tag: routed }, () => {
    /** Run `work` for a new member of `role` who owns a route. */
    const withRouteOwner = (
      admin: APIRequestContext,
      role: string,
      work: (member: Member, route: string) => Promise<void>,
    ): Promise<void> =>
      withMember(admin, role, async (member) => {
        const route = fresh('chat-line-');
        try {
          await createRoute(member.api, route, { runsAs: member.keyId });
          await work(member, route);
        } finally {
          await deleteRoute(member.api, route);
        }
      });

    test('a viewer changes their own list and not the one for everyone', async ({ page }) => {
      await withBootApi((admin) =>
        withMember(admin, 'viewer', async ({ api, key }) => {
          await declareMyPdfToText(api, READER);
          await declareMyPdfToText(api, OTHER_READER);
          await openPage(page, key);
          await expect(conversionRow(page, 'everyone', 'PDF', PLATFORM_READER)).toBeVisible();
          await expect(card(page, 'everyone').getByRole('button')).toHaveCount(0);

          const own = card(page, 'own');
          for (const name of [
            'Add conversion',
            `Remove ${READER} for PDF to Text`,
            `Remove ${OTHER_READER} for PDF to Text`,
            `Make default: ${OTHER_READER} for PDF to Text`,
          ]) {
            await expect(own.getByRole('button', { name, exact: true })).toBeVisible();
          }
        }),
      );
    });

    test("an editor adds a conversion of their own and sets their route's lines", async ({
      page,
    }) => {
      await withBootApi((admin) =>
        withRouteOwner(admin, 'editor', async (member, route) => {
          await findPage(page, member);
          await expect(conversionRow(page, 'everyone', 'PDF', PLATFORM_READER)).toBeVisible();
          await expect(
            card(page, 'everyone').getByRole('button', { name: 'Add conversion' }),
          ).toHaveCount(0);
          await submitAdd(await fillAdd(page, 'own', READER, 'PDF'));
          await expect(conversionRow(page, 'own', 'PDF', READER)).toBeVisible();
          await addPdfLine(page, route);
          await expect(await placeRow(page, route)).toContainText(`PDF to Text · ${READER}`);
        }),
      );
    });

    test('a member who edits routes alone types the tool and its input', async ({ page }) => {
      /** Fill the add dialog with typed names, for a member who can list no tool. */
      const fillTyped = async (tool: string, from: string): Promise<Locator> => {
        const dialog = await openAdd(page, 'own');
        const box = dialog.getByRole('textbox', { name: 'Tool', exact: true });
        await box.fill(tool);
        await box.press('Tab');
        await pickFormat(page, dialog, 'From', from);
        await pickFormat(page, dialog, 'To', 'Text');
        await expect(dialog.getByRole('textbox', { name: 'Input for the file' })).toBeVisible();
        return dialog;
      };
      await withBootApi((admin) =>
        withRoutesRole(admin, (role) =>
          withRouteOwner(admin, role, async (member, route) => {
            await findPage(page, member);
            const everyones = conversionRow(page, 'everyone', 'PDF', PLATFORM_READER);
            await expect(everyones).toBeVisible();

            await submitAdd(await fillTyped(READER, 'PDF'));
            await expect(conversionRow(page, 'own', 'PDF', READER)).toBeVisible();

            const dialog = await fillTyped(QUERY_READER, 'PNG image');
            await submitAdd(dialog);
            const input = dialog.getByRole('textbox', { name: 'Input for the file' });
            await expect(input).toHaveAccessibleDescription(
              /Name which of document, query gets the file\./,
            );
            await input.fill('document');
            await submitAdd(dialog);
            await expect(conversionRow(page, 'own', 'PNG image', QUERY_READER)).toBeVisible();

            // A tool that carries the tooltip is a button of its own name.
            for (const tool of [PLATFORM_READER, READER, QUERY_READER]) {
              await expect(page.getByRole('button', { name: tool, exact: true })).toHaveCount(0);
            }

            await addPdfLine(page, route);
            await expect(await placeRow(page, route)).toContainText(`PDF to Text · ${READER}`);
          }),
        ),
      );
    });

    test.describe('', { tag: needs('setting:scripted-agent-kind') }, () => {
      test("a colleague's shared agent template shows its owner's tool and no Edit", async ({
        page,
      }) => {
        const agent = fresh('e2e-shared-');
        await withBootApi((admin) =>
          keepingConversions(admin, () =>
            withMember(admin, 'editor', async (member) => {
              try {
                await createAgent(admin, agent);
                await setPdfToText(admin, 'agents', agent);
                await declareMyPdfToText(admin, READER);
                await ok(
                  await admin.post(`/api/agents/${agent}/share`, { data: { with: [member.id] } }),
                  `share agent ${agent}`,
                );
                const { owner } = await dataOf<{ owner: string }>(admin, `/api/agents/${agent}`);
                const principals = await dataOf<{ user_id: string; display_name: string }[]>(
                  admin,
                  '/api/auth/principals',
                );
                const ownerName = principals.find(({ user_id }) => user_id === owner)?.display_name;
                if (ownerName === undefined) throw new Error(`no principal ${owner}`);

                await openPage(page, member.key);
                const row = await placeRow(page, agent);
                await expect(row.getByRole('cell', { name: ownerName, exact: true })).toBeVisible();
                await expect(row).toContainText(`PDF to Text · ${READER}`);
                await expect(row.getByRole('button')).toHaveCount(0);
                await expect(conversionRow(page, 'everyone', 'PDF', PLATFORM_READER)).toBeVisible();
              } finally {
                await deleteAgent(admin, agent);
              }
            }),
          ),
        );
      });
    });
  });
});
