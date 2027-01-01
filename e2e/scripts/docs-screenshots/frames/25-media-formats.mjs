/**
 * The Media formats screen: the platform's own conversions, the owner's with the presets its
 * seed makes, and the places that convert files, two of them with lines the seed sets.
 *
 * - media-formats — the page whole: the conversions for everyone, the owner's own with the
 *   default of a format that has two tools, and the places with what each converts.
 * - media-formats-add — the dialog that adds a conversion for everyone, filled: the tool that
 *   does the pair today and the box that would replace it. Nothing is submitted.
 * - media-formats-lines — the dialog that sets which files a route converts, on its three
 *   lines. Nothing is saved.
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { VIEWPORT, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { pickRouteOption } from '../shared/form-acts.mjs';

/** The route whose lines the seed sets. */
const ROUTE = 'docs-demo-chat';

/** Its row in the places' table: the page's last read, so the two lists stand by then too. */
const ROUTE_EDIT = `button[aria-label="Edit ${ROUTE}"]`;

const visible = /** @type {const} */ ({ state: 'visible', timeout: WAIT_TIMEOUT });

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    name: 'media-formats',
    path: '/media-formats',
    wait: ROUTE_EDIT,
    action: async (page) => {
      for (const [list, tool] of /** @type {const} */ ([
        ['conversions-everyone', 'document_link_to_text'],
        ['conversions-own', 'acme_transcriber'],
      ])) {
        await page
          .getByTestId(list)
          .getByRole('cell', { name: tool, exact: true })
          .first()
          .waitFor(visible);
      }
      const end = await page
        .locator('#main-content .tai-card')
        .last()
        .evaluate((el) => el.getBoundingClientRect().bottom + globalThis.scrollY);
      await page.setViewportSize({
        width: VIEWPORT.width,
        height: Math.max(VIEWPORT.height, Math.ceil(end) + 48),
      });
    },
  },
  {
    name: 'media-formats-add',
    path: '/media-formats',
    wait: ROUTE_EDIT,
    action: async (page) => {
      await page
        .getByTestId('conversions-everyone')
        .getByRole('button', { name: 'Add conversion', exact: true })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Add conversion for everyone' });
      await dialog.getByRole('combobox', { name: 'Tool', exact: true }).click();
      await page.getByRole('combobox', { name: 'Search tools' }).fill('acme_ocr');
      await page.getByRole('option', { name: /(^|\()acme_ocr\)?$/ }).click();
      await pickRouteOption(page, dialog, 'From', 'PDF');
      await pickRouteOption(page, dialog, 'To', 'Text');
      await dialog
        .getByText('PDF to Text is done by document_link_to_text today.', { exact: true })
        .waitFor(visible);
      await dialog.getByRole('checkbox', { name: 'Use acme_ocr instead' }).waitFor(visible);
      // Enabled once the tool's own inputs are read.
      await dialog
        .getByRole('button', { name: 'Add', exact: true, disabled: false })
        .waitFor(visible);
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    name: 'media-formats-lines',
    path: '/media-formats',
    wait: ROUTE_EDIT,
    action: async (page) => {
      await page.locator(ROUTE_EDIT).click();
      const dialog = page.getByRole('dialog', { name: `Conversions of ${ROUTE}` });
      for (const [line, from] of [
        ['Line 1, from', 'PDF'],
        ['Line 2, from', 'PNG image'],
        ['Line 3, from', 'OGG audio'],
      ]) {
        await dialog
          .getByRole('combobox', { name: line, exact: true })
          .filter({ hasText: from })
          .waitFor(visible);
      }
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
