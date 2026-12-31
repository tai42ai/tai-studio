/**
 * The credential screen's own design-system contract, as opposed to the metadata
 * behaviour `login-renderer.test.tsx` covers: a button method renders as an
 * anchor styled like a secondary `Button`, and that anchor is a CONTROL, so its
 * only boundary may not be the decorative border token. The anchor leaves the page, so it
 * also carries the page's return.
 */
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { installServer, renderStudio, server } from './test-harness';

installServer();

/** The one shape that renders as a secondary `Button` link: a `button` method. */
function buttonMethod(): ReturnType<typeof http.get> {
  return http.get('*/api/login/methods', () =>
    HttpResponse.json({
      data: {
        needs_setup: false,
        claim_fragment_key: 'claim',
        methods: [
          {
            shape: 'button',
            id: 'sso',
            label: 'Continue with SSO',
            href: '/api/login/sso/start',
          },
        ],
      },
    }),
  );
}

describe('login page — control boundaries', () => {
  it('draws every control with the contrast-safe border, never the decorative one', async () => {
    // `tokens.css`: the decorative border sits below 3:1 and "may never be a
    // control's only boundary". Derived over the whole rendered screen, so a
    // control added later is judged by the same rule rather than by a list.
    server.use(buttonMethod());
    renderStudio({ initialPath: '/login' });

    await screen.findByRole('link', { name: /Continue with SSO/ });

    const controls = [
      ...document.body.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [role="button"], [role="link"]',
      ),
    ];
    const name = (node: HTMLElement): string =>
      `${node.tagName.toLowerCase()}: ${node.textContent}`;
    // Read the longhand FIRST: `borderColor` is what a `border-color` declaration
    // and the `border` shorthand both resolve to, so a control that names the
    // decorative token either way is caught.
    const boundary = (node: HTMLElement): string => node.style.borderColor || node.style.border;

    expect(
      controls.filter((node) => boundary(node).includes('var(--tai-color-border)')).map(name),
    ).toEqual([]);

    // The positive half: a control with NO boundary at all would satisfy the
    // negative assertion trivially, so the button method must actually be drawn as
    // the design system's secondary control — whose contrast-safe border the SDK's
    // own token gate guarantees — rather than a bespoke inline boundary here.
    const sso = screen.getByRole('link', { name: /Continue with SSO/ });
    expect(sso.className).toContain('tai-btn-secondary');
  });
});

describe('login page — the return of a button method', () => {
  it("carries the page's return on the link that leaves the page", async () => {
    server.use(buttonMethod());
    renderStudio({ initialPath: '/login?redirect=%2Fauthorize%3Frequest%3Dreq-1' });

    expect(await screen.findByRole('link', { name: /Continue with SSO/ })).toHaveAttribute(
      'href',
      '/api/login/sso/start?redirect=%2Fauthorize%3Frequest%3Dreq-1',
    );
  });

  it('carries the root for a return that leaves the Studio', async () => {
    server.use(buttonMethod());
    renderStudio({ initialPath: '/login?redirect=https%3A%2F%2Fevil.example' });

    expect(await screen.findByRole('link', { name: /Continue with SSO/ })).toHaveAttribute(
      'href',
      '/api/login/sso/start?redirect=%2F',
    );
  });
});
