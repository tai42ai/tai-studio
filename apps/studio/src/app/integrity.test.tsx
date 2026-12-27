/**
 * The shell's integrity warning follows what the browser did with a wrong hash in the
 * probe's frame. jsdom fetches no script, so each load's outcome is dispatched here.
 */
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { okChannels, okPlugins } from './test-capabilities-support';
import { installServer, renderStudio, server } from './test-harness';

installServer();

beforeEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

interface Probe {
  readonly map: HTMLScriptElement;
  /** The load by the address the frame's import map does not name. */
  readonly unnamed: HTMLScriptElement;
  /** The load by the address the map gives the wrong hash. */
  readonly named: HTMLScriptElement;
}

/** Mount the signed-in shell and hand back the scripts of its probe's frame. */
async function probeOfShell(): Promise<Probe> {
  server.use(okPlugins, okChannels);
  renderStudio({ initialPath: '/interactions', sessionKey: 'k-integrity' });
  const frame = await screen.findByTestId<HTMLIFrameElement>('integrity-probe');
  return waitFor(() => {
    const scripts = [...(frame.contentDocument?.querySelectorAll('script') ?? [])];
    const [map, ...loads] = scripts;
    if (map === undefined) throw new Error('the frame holds no import map yet');
    const { integrity } = JSON.parse(map.text) as { integrity: Record<string, string> };
    const named = loads.find((script) => script.src in integrity);
    const unnamed = loads.find((script) => !(script.src in integrity));
    if (named === undefined || unnamed === undefined) throw new Error('a load is missing');
    return { map, named, unnamed };
  });
}

async function probeGone(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByTestId('integrity-probe')).toBeNull();
  });
}

describe('the integrity warning', () => {
  it('shows once the browser loads a file under a wrong hash', async () => {
    const { named, unnamed } = await probeOfShell();
    fireEvent.load(unnamed);
    fireEvent.load(named);
    expect(await screen.findByTestId('integrity-banner')).toHaveTextContent(
      /byte-integrity not enforced by this browser/i,
    );
    await probeGone();
  });

  it('shows when both loads are refused: the refusal says nothing of the hash', async () => {
    const { named, unnamed } = await probeOfShell();
    fireEvent.error(unnamed);
    fireEvent.error(named);
    expect(await screen.findByTestId('integrity-banner')).toBeInTheDocument();
  });

  it('stays away when only the wrong hash is refused', async () => {
    const { named, unnamed } = await probeOfShell();
    fireEvent.load(unnamed);
    fireEvent.error(named);
    await probeGone();
    expect(screen.queryByTestId('integrity-banner')).toBeNull();
  });

  it('stays away until both loads have answered', async () => {
    const { named } = await probeOfShell();
    expect(screen.queryByTestId('integrity-banner')).toBeNull();
    fireEvent.load(named);
    expect(screen.getByTestId('integrity-probe')).toBeInTheDocument();
    expect(screen.queryByTestId('integrity-banner')).toBeNull();
  });

  it("asks for one file of the Studio's own by two addresses, with the page's nonce", async () => {
    const pageScript = document.createElement('script');
    pageScript.type = 'importmap';
    pageScript.setAttribute('nonce', 'n-1');
    document.head.append(pageScript);
    onTestFinished(() => {
      pageScript.remove();
    });

    const { map, named, unnamed } = await probeOfShell();
    const files = [named, unnamed].map((script) => new URL(script.src));
    expect(files.map(({ origin, pathname }) => origin + pathname)).toEqual([
      `${window.location.origin}/vendor/react.js`,
      `${window.location.origin}/vendor/react.js`,
    ]);
    expect([map, named, unnamed].map((script) => script.nonce)).toEqual(['n-1', 'n-1', 'n-1']);
    expect([named, unnamed].map((script) => script.type)).toEqual(['module', 'module']);
  });
});
