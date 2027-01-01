/**
 * The accessibility audit's AUTOMATED pass, run in a REAL browser against the
 * live boot skeleton. `viewport-sweep.spec.ts` proves the credential screen alone
 * carries no critical/serious axe violation; this walks the WHOLE authed feature
 * set in BOTH themes and holds every screen to the same bar — a redesign that
 * restyles light and dark separately can regress one theme's contrast, focus
 * order, or name/role/value while the other stays clean.
 *
 * axe is scoped to the WCAG 2.0/2.1 A + AA rule tags, which is this repository's
 * stated conformance target; any violation returned is a genuine conformance
 * failure. The blocking assertion is zero critical/serious per screen; the full
 * violation list per screen/theme is written to `test-results/a11y-<theme>.json`
 * as the audit's evidence.
 *
 * axe does NOT see non-text contrast, hover/focus-only states, on-tint pairs, the
 * computed type floor, or a motion preference — the manual protocol and the
 * contrast script cover those. The two checks at the foot of this file are the
 * two of those that a laid-out document reveals mechanically: the 11 px type
 * floor (nothing renders below it) and the reduced-motion token collapse.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { walkAddConnector } from './added-server-stubs';
import { openSessionDialog, openWaitingSession } from './agent-session-stubs';
import {
  CONNECTOR_ROUTE,
  CONVERTING_PLACE,
  FEATURE_ROUTES,
  horizontalOverflow,
  openAddConversion,
  openConnectDialog,
  openHeldPresetDelete,
  openMediaFormats,
  openPlaceLines,
  openRouteDialog,
  openSandboxProfileDialog,
  openSandboxProfiles,
  openVariableDialog,
  seedCredential,
  serveConnector,
  SESSIONS_ROUTE,
} from './helpers';
import { walkPublishing } from './publishing-stubs';
import { openRunsTab } from './runs-stubs';

/** The A + AA rule tags across WCAG 2.0 and 2.1 — this repository's conformance target. */
const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] as const;

/** Wait until the routed page is not just mounted but SETTLED: its `<h1>` is
 * visible, its web fonts are ready, and no loading skeleton is still on screen.
 * axe reads the laid-out, painted document, so analysing before a screen's data
 * has resolved measures a transient (a control mid-load) rather than the design —
 * a false positive that flaps between runs. The skeleton count reaching zero is
 * the one "data resolved" signal every feature screen shares. */
async function waitForFeaturePage(page: Page): Promise<void> {
  await expect(page.locator('#main-content h1').first()).toBeVisible();
  await expect(page.locator('.tai-skeleton')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

interface ScreenReport {
  route: string;
  violations: {
    id: string;
    impact: string | null | undefined;
    help: string;
    nodes: number;
    targets: string[];
  }[];
}

test.describe('', { tag: needs() }, () => {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`axe A+AA sweep (${scheme})`, () => {
      test.use({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });

      test('every feature screen carries no critical or serious violation', async ({ page }) => {
        // One test walks every feature screen through `axe.analyze` so both themes
        // are held to the same bar and each theme emits a single evidence file. A
        // per-screen analyse of a laid-out document is heavy (~0.5-2.3 s), so the
        // walk is the suite's longest test. Its bound follows the config's rule (a
        // bound on a hang, twice the slowest completed walk) and comes out above the
        // config's per-test bound, so the walk carries its own.
        // Times as Playwright reports them: on the CI runner (ubuntu-latest) up to
        // 21.1 s over six whole-suite runs; on a 20-core host shared with other work
        // at a 1-min load average of 18-121 up to 96.8 s; while a busy-loop load
        // generator at equal priority held that average at 109-138, 157.279 s (the
        // dark theme). Twice that, rounded up to the next 10 s.
        test.setTimeout(320_000);
        // Disable animations for the scan. axe reads the painted document at one
        // instant; a control caught mid-transition (a button's 150 ms disabled ->
        // enabled colour fade) samples an INTERMEDIATE colour pair that neither
        // stable state ever rests at, which WCAG does not evaluate. Reduced-motion
        // collapses the motion tokens to 0 ms, so every control is at its final
        // colour when measured — the theme pin (colorScheme) is preserved.
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await seedCredential(page);
        const report: ScreenReport[] = [];
        const blocking: string[] = [];

        // One axe pass over the document as it stands, filed under `route`.
        const audit = async (route: string): Promise<void> => {
          const results = await new AxeBuilder({ page }).withTags([...WCAG_AA_TAGS]).analyze();

          report.push({
            route,
            violations: results.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              help: v.help,
              nodes: v.nodes.length,
              targets: v.nodes.flatMap((n) => n.target.map((t) => String(t))),
              data: v.nodes.flatMap((n) => n.any.map((a): unknown => a.data)),
            })),
          });
          for (const v of results.violations) {
            if (v.impact === 'critical' || v.impact === 'serious') {
              blocking.push(`${route} [${scheme}]: ${v.id} (${v.impact}) — ${v.help}`);
            }
          }
        };

        for (const route of FEATURE_ROUTES) {
          if (route === CONNECTOR_ROUTE) await serveConnector(page);
          await page.goto(route);
          await waitForFeaturePage(page);
          const theme = await page.evaluate(() =>
            document.documentElement.getAttribute('data-theme'),
          );
          expect(theme, `data-theme did not resolve to ${scheme} on ${route}`).toBe(scheme);
          await audit(route);
          if (route === SESSIONS_ROUTE) {
            // The list with a session of every state, then the open dialog with its fields drawn.
            await openSessionDialog(page, async () => {
              await waitForFeaturePage(page);
              await audit(`${route} (every state)`);
            });
            await audit(`${route} (open dialog)`);
            // One session's page: its timeline, a question's card, the composer and the rail.
            await openWaitingSession(page);
            await waitForFeaturePage(page);
            await audit(`${route} (a session, waiting)`);
            // The screens after it are audited over the live server's own reads.
            await page.unrouteAll();
          }
          if (route === CONNECTOR_ROUTE) {
            // The connect dialog: the ways' chooser above the chosen way's body.
            await openConnectDialog(page);
            await audit(`${route} (connect dialog)`);
            // The connectors' list with rows, and each step of the dialog that adds one.
            await walkAddConnector(page, async (view) => {
              await waitForFeaturePage(page);
              await audit(`/connectors (${view})`);
            });
            // The screens after it are audited over the live server's own reads.
            await page.unrouteAll();
          }
          if (route === '/presets') {
            // The delete confirm with the holder list that keeps Delete disabled.
            await openHeldPresetDelete(page);
            await audit(`${route} (delete preset, held)`);
          }
          if (route === '/media-formats') {
            // The three tables with rows, then the dialog that adds a conversion and the one
            // that sets a place's lines.
            await openMediaFormats(page);
            await waitForFeaturePage(page);
            await audit(`${route} (with rows)`);
            await openAddConversion(page);
            await audit(`${route} (add conversion)`);
            await page.keyboard.press('Escape');
            const lines = await openPlaceLines(page);
            await expect(lines.getByRole('group', { name: 'Line 2', exact: true })).toBeVisible();
            await audit(`${route} (a place's lines)`);
            // The screens after it are audited over the live server's own reads.
            await page.unrouteAll();
          }
          if (route === '/variables') {
            // The dialog that adds a variable, its fields and their help drawn.
            await openVariableDialog(page);
            await audit(`${route} (add variable)`);
          }
          if (route === '/conversations') {
            // The route create dialog with its target and door pickers drawn.
            await openRouteDialog(page);
            await audit(`${route} (create route, pickers drawn)`);
          }
          if (route === '/publishing') {
            // The boot has no publish domain, so the route itself shows the off note; its
            // tables, cards and dialogs are drawn over served publications.
            await walkPublishing(page, async (view) => {
              await waitForFeaturePage(page);
              await audit(`${route} (${view})`);
            });
            // The screens after it are audited over the live server's own reads.
            await page.unrouteAll();
          }
          if (route === '/settings') {
            // The Sandbox profiles tab with its rows, then the dialog that adds one.
            await openSandboxProfiles(page);
            await waitForFeaturePage(page);
            await audit(`${route} (sandbox profiles)`);
            await openSandboxProfileDialog(page);
            await audit(`${route} (add sandbox profile)`);
          }
        }

        // The Runs tab: own and facts-only rows, a turn's calls disclosed. Last, since the reads
        // it serves stay served.
        await openRunsTab(page);
        await waitForFeaturePage(page);
        await audit('/observability (runs tab)');

        const evidenceDir = join(test.info().project.outputDir, 'a11y-evidence');
        mkdirSync(evidenceDir, { recursive: true });
        writeFileSync(join(evidenceDir, `a11y-${scheme}.json`), JSON.stringify(report, null, 2));
        expect(blocking, blocking.join('\n')).toEqual([]);
      });
    });
  }

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the Media formats page by keyboard (${scheme})`, () => {
      test.use({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });

      /** With the focus on a box, open it, find `option` by its name and take it. */
      const chooseByKeyboard = async (page: Page, option: string): Promise<void> => {
        await page.keyboard.press('Enter');
        await expect(page.getByRole('listbox')).toBeVisible();
        await page.keyboard.type(option);
        await expect(page.getByRole('option', { name: option, exact: true })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('listbox')).toHaveCount(0);
      };

      test('the dialog that adds a conversion is filled and left', async ({ page }) => {
        await seedCredential(page);
        await openMediaFormats(page);
        const add = page
          .getByTestId('conversions-own')
          .getByRole('button', { name: 'Add conversion', exact: true });
        await add.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: 'Add your own conversion' });
        const from = dialog.getByRole('combobox', { name: 'From', exact: true });
        const to = dialog.getByRole('combobox', { name: 'To', exact: true });
        await dialog.getByRole('combobox', { name: 'Tool', exact: true }).focus();
        await page.keyboard.press('Tab');
        await expect(from).toBeFocused();
        await chooseByKeyboard(page, 'PDF');
        await expect(from).toHaveText('PDF');
        await expect(from).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(to).toBeFocused();
        await chooseByKeyboard(page, 'Text');
        await expect(to).toHaveText('Text');
        await expect(dialog.getByText('PDF to Text is done by acme_notes today.')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(add).toBeFocused();
      });

      test("a place's lines are walked, one is added, and the dialog is left", async ({ page }) => {
        await seedCredential(page);
        await openMediaFormats(page);
        const edit = page.getByRole('button', { name: `Edit ${CONVERTING_PLACE}`, exact: true });
        await edit.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: `Conversions of ${CONVERTING_PLACE}` });
        await dialog.getByRole('combobox', { name: 'Line 2, from', exact: true }).focus();
        for (const stop of [
          dialog.getByRole('combobox', { name: 'Line 2, to', exact: true }),
          dialog.getByRole('button', { name: 'Remove line 2', exact: true }),
          dialog.getByRole('button', { name: 'Add line', exact: true }),
        ]) {
          await page.keyboard.press('Tab');
          await expect(stop).toBeFocused();
        }
        await page.keyboard.press('Enter');
        await expect(
          dialog.getByRole('combobox', { name: 'Line 3, from', exact: true }),
        ).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(edit).toBeFocused();
      });
    });
  }

  test.describe('credential screen axe A+AA (both themes)', () => {
    for (const scheme of ['light', 'dark'] as const) {
      test(`no critical or serious violation (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto('/login');
        await expect(
          page.getByRole('heading', { level: 1, name: 'Sign in to the Studio' }),
        ).toBeVisible();
        const results = await new AxeBuilder({ page }).withTags([...WCAG_AA_TAGS]).analyze();
        const blocking = results.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious',
        );
        expect(blocking.map((v) => `${v.id} — ${v.help}`)).toEqual([]);
      });
    }
  });

  // ---- Computed type floor: nothing renders below 11 px --------------------------
  // The token scale floors at `--tai-text-xs` (11 px); this proves no rendered text
  // element resolves BELOW that floor at the browser, which axe never checks. Dense,
  // label-heavy screens are the ones where a stray sub-floor size would hide.
  const FLOOR_SCREENS = ['/observability', '/settings', '/tools', '/system'] as const;

  test.describe('computed type floor (>= 11 px)', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('no visible text renders below the 11 px floor', async ({ page }) => {
      await seedCredential(page);
      const offenders: string[] = [];
      for (const route of FLOOR_SCREENS) {
        await page.goto(route);
        await waitForFeaturePage(page);
        const found = await page.evaluate(() => {
          const bad: { size: number; tag: string; text: string }[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            const text = (node.textContent ?? '').trim();
            if (!text) continue;
            const el = node.parentElement;
            if (!el) continue;
            const style = getComputedStyle(el);
            if (style.visibility === 'hidden' || style.display === 'none') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const size = parseFloat(style.fontSize);
            // 10.9 tolerates sub-pixel rounding of the 11 px (0.6875rem) token while
            // still catching a genuine 10 px / 9 px slip.
            if (size < 10.9) {
              bad.push({ size, tag: el.tagName.toLowerCase(), text: text.slice(0, 40) });
            }
          }
          return bad;
        });
        for (const b of found) {
          offenders.push(`${route}: ${String(b.size)}px <${b.tag}> "${b.text}"`);
        }
      }
      expect(offenders, offenders.join('\n')).toEqual([]);
    });
  });

  // ---- Reduced-motion: the motion tokens collapse to 0 ms -------------------------
  // The token sheet zeroes `--tai-motion-fast`/`--tai-motion-base` under
  // `prefers-reduced-motion: reduce`; every consumer (this repo's classes and plugin
  // code that spells the token) honours the preference through that one collapse.
  test.describe('reduced-motion', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('the published motion tokens resolve to 0 ms', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await seedCredential(page);
      await page.goto('/observability');
      await waitForFeaturePage(page);
      const tokens = await page.evaluate(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          fast: s.getPropertyValue('--tai-motion-fast').trim(),
          base: s.getPropertyValue('--tai-motion-base').trim(),
        };
      });
      // The browser serializes a zero duration as either `0s` or `0ms`; both mean
      // the motion collapsed. Assert the numeric value is zero, unit-agnostically.
      expect(tokens.fast).toMatch(/^0m?s$/);
      expect(tokens.base).toMatch(/^0m?s$/);
    });
  });

  // ---- 1.4.12 text-spacing: the WCAG override does not clip or overflow -----------
  // Apply the exact user-stylesheet 1.4.12 asks a page to survive (line-height 1.5,
  // letter/word/paragraph spacing), then assert the document still does not scroll
  // sideways — the failure mode text-spacing exposes.
  test.describe('1.4.12 text-spacing', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('applying the WCAG text-spacing override causes no horizontal overflow', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto('/settings');
      await expect(page.locator('#main-content h1').first()).toBeVisible();
      await page.addStyleTag({
        content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
        word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`,
      });
      const overflow = await horizontalOverflow(page);
      expect(overflow, 'text-spacing override pushed the document sideways').toBeLessThanOrEqual(0);
    });
  });
});
