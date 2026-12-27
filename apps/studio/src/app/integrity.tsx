/**
 * Whether the browser enforces import-map `integrity`, the check that holds every served
 * Studio-plugin bundle to its manifest hash. A browser that lacks it ignores the entries and
 * loads unchecked, and no platform flag tells it apart: support for import maps came years
 * before support for their `integrity`. So the browser is tried, and where the check does not
 * hold the shell shows a LOUD, non-blocking warning banner.
 */
import { AlertTriangleIcon } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The Studio's own file the frame loads: it imports nothing, so it needs no map to run. */
const PROBED_FILE = '/vendor/react.js';

/** A well-formed hash no file has: a browser skips a malformed one and loads the file. */
const WRONG_HASH = `sha384-${'A'.repeat(64)}`;

/**
 * Try the check in a blank frame, which has an import map of its own under the page's content
 * policy: its map gives one of the Studio's files a wrong hash, and the file is loaded by an
 * address the map does not name and by the one it does. The check holds only when the first
 * arrives and the second is refused. `onAnswer` is told once both loads have ended; the
 * returned function drops the frame.
 */
export function probeImportMapIntegrity(onAnswer: (enforced: boolean) => void): () => void {
  const named = `${window.location.origin}${PROBED_FILE}`;
  const unnamed = `${named}?unnamed`;
  const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;

  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.dataset.testid = 'integrity-probe';

  const run = async (): Promise<void> => {
    const page = frame.contentDocument;
    if (page === null) throw new Error('the integrity probe has no document of its own');
    const script = (type: string): HTMLScriptElement => {
      const element = page.createElement('script');
      element.type = type;
      if (nonce !== undefined) element.nonce = nonce;
      return element;
    };
    const arrives = (src: string): Promise<boolean> =>
      new Promise((resolve) => {
        const element = script('module');
        element.src = src;
        element.addEventListener('load', () => {
          resolve(true);
        });
        element.addEventListener('error', () => {
          resolve(false);
        });
        page.head.append(element);
      });

    const map = script('importmap');
    map.text = JSON.stringify({ integrity: { [named]: WRONG_HASH } });
    page.head.append(map);
    const [plain, wronglyHashed] = await Promise.all([arrives(unnamed), arrives(named)]);
    onAnswer(plain && !wronglyHashed);
    frame.remove();
  };
  // Some browsers replace a new frame's document until its load event.
  frame.addEventListener('load', () => void run(), { once: true });
  document.body.append(frame);
  return () => {
    frame.remove();
  };
}

/**
 * The loud, non-blocking banner shown when integrity is not enforced. It is a
 * DEGRADED state, not a failure — the app works, the byte-check does not — so it
 * wears the design system's warn surface and announces politely (`role="status"`)
 * rather than the assertive error surface, which would state a severity it does
 * not have and interrupt on every navigation.
 */
export function IntegrityBanner(): ReactNode {
  return (
    <div
      data-testid="integrity-banner"
      role="status"
      className="tai-warn-state tai-stack tai-stack-2"
    >
      <strong
        className="tai-row"
        style={{ gap: 'var(--tai-space-2)', color: 'var(--tai-color-warn-text)' }}
      >
        <AlertTriangleIcon />
        Plugin integrity not enforced
      </strong>
      <p style={{ margin: 0 }}>
        Studio-plugin byte-integrity not enforced by this browser: served plugin bundles are not
        byte-verified against their manifest hashes. Update to a current Chrome, Firefox, or Safari
        for full protection.
      </p>
    </div>
  );
}
