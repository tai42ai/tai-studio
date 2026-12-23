/**
 * The DOM stylesheet injector: the link stands once it loads, and is gone where it fails or
 * the host stops waiting for it.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { nativeLoadStylesheet } from './plugin-loader-native';

const link = () => document.head.querySelector('link[rel="stylesheet"]');

afterEach(() => {
  link()?.remove();
});

describe('nativeLoadStylesheet', () => {
  it('resolves with the remover of a link that loaded, which a later abort leaves', async () => {
    const controller = new AbortController();
    const load = nativeLoadStylesheet('/a.css', 'sha384-aaa', controller.signal);
    link()?.dispatchEvent(new Event('load'));

    const remove = await load;
    controller.abort();
    expect(link()).toHaveAttribute('href', '/a.css');

    remove();
    expect(link()).toBeNull();
  });

  it('removes the link and rejects when it fails to load', async () => {
    const load = nativeLoadStylesheet('/a.css', 'sha384-aaa', new AbortController().signal);
    link()?.dispatchEvent(new Event('error'));

    await expect(load).rejects.toThrow('stylesheet failed to load (fetch or integrity): /a.css');
    expect(link()).toBeNull();
  });

  it('removes the link and rejects with the reason when the signal aborts first', async () => {
    const controller = new AbortController();
    const reason = new Error('stopped');
    const load = nativeLoadStylesheet('/a.css', 'sha384-aaa', controller.signal);

    controller.abort(reason);

    await expect(load).rejects.toBe(reason);
    expect(link()).toBeNull();
  });
});
