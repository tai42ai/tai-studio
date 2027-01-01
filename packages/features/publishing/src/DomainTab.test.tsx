import { type ApiClient, ApiError, type MeProjection } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DomainTab } from './DomainTab';
import { EDITOR, publishingFacts, renderWithProviders } from './test-utils';

const OWN_DOMAIN = publishingFacts({
  domain: 'pages.example.com',
  base_url: 'https://platform.example.com:8443',
});
const ADMINISTRATOR: MeProjection = { ...EDITOR, admin: true };
const OFF_TEXT = 'publishing requires TAI_PUBLIC_BASE_URL to be set';

function publishingOff(): ApiError {
  return new ApiError(OFF_TEXT, 501, 'publishing-not-configured');
}

function renderTab(
  getPublishing: ApiClient['getPublishing'],
  options: { readonly projection?: MeProjection; readonly client?: Partial<ApiClient> } = {},
) {
  return renderWithProviders(
    <FailedRefreshBoundary noun="publishing">
      <DomainTab lineEnds={unheldLineEnds} />
    </FailedRefreshBoundary>,
    { projection: options.projection, client: { getPublishing, ...options.client } },
  );
}

function itemsUnder(heading: string): (string | null)[] {
  const card = screen.getByRole('heading', { name: heading }).parentElement;
  return [...(card?.querySelectorAll('li') ?? [])].map((item) => item.textContent);
}

describe('DomainTab', () => {
  it('names the domain in force and the setting it comes from', async () => {
    renderTab(() => Promise.resolve(OWN_DOMAIN));
    expect(await screen.findByText('pages.example.com')).toBeInTheDocument();
    expect(screen.getByText('pages.example.com').parentElement).toHaveTextContent(
      /^pages\.example\.com, set by TAI_PUBLICATIONS_DOMAIN\.$/,
    );
  });

  it("names the platform's own host where no domain is set", async () => {
    renderTab(() =>
      Promise.resolve(publishingFacts({ domain: 'platform.example.com', source: 'platform_host' })),
    );
    expect((await screen.findByText('platform.example.com')).parentElement?.textContent).toBe(
      "platform.example.com, the platform's own host (TAI_PUBLIC_BASE_URL). " +
        'Set TAI_PUBLICATIONS_DOMAIN to publish under a domain of its own.',
    );
  });

  it('lists what the front door needs, under the domain in force and the base URL given', async () => {
    renderTab(() => Promise.resolve(OWN_DOMAIN));
    await screen.findByRole('heading', { name: 'What the front door needs' });
    expect(itemsUnder('What the front door needs')).toEqual([
      'A DNS record for *.pages.example.com pointing at this platform.',
      "Each request's Host header passed to the platform unchanged.",
      'A certificate for *.pages.example.com; preview links are names under it too.',
      'For a custom domain, a certificate obtained on demand: the front door may ask ' +
        'https://platform.example.com:8443/api/publishing/tls-ask?domain= and receives 200 for a ' +
        'domain a publication carries.',
      'The front door declared as the proxy this platform trusts, ' +
        'TAI_RATE_LIMIT_TRUSTED_PROXIES or TAI_RATE_LIMIT_TRUSTED_HOPS, so each visitor has a ' +
        'flood budget of their own; undeclared, all visitors of all publications share one.',
    ]);
    const guide = screen.getByRole('link', { name: 'How to set up the front door' });
    expect(guide).toHaveAttribute(
      'href',
      'https://docs.tai42.ai/operate/publications#the-front-door',
    );
    expect(guide).toHaveAttribute('target', '_blank');
  });

  it('lists files, apps and each page kind by its label', async () => {
    renderTab(() => Promise.resolve(OWN_DOMAIN));
    await screen.findByRole('heading', { name: 'Kinds' });
    expect(itemsUnder('Kinds')).toEqual(['Files', 'App', 'Chat']);
  });

  it('draws no field for a caller who may not write the environment', async () => {
    renderTab(() => Promise.resolve(OWN_DOMAIN));
    await screen.findByText('pages.example.com');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it("shows the server's refusal while publishing is off, and no other card", async () => {
    renderTab(() => Promise.reject(publishingOff()), {
      projection: ADMINISTRATOR,
      client: {
        getSettingsSchema: () => new Promise(() => undefined),
        getConfigMode: () => new Promise(() => undefined),
      },
    });
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(OFF_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'What the front door needs' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Kinds' })).toBeNull();
  });

  it('puts the off note in the place of facts already read', async () => {
    const getPublishing = vi
      .fn<ApiClient['getPublishing']>()
      .mockResolvedValueOnce(OWN_DOMAIN)
      .mockRejectedValue(publishingOff());
    renderTab(getPublishing);
    await screen.findByText('pages.example.com');
    refocusWindow();
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.queryByText('pages.example.com')).toBeNull();
    expect(screen.queryByText(/Could not refresh/)).toBeNull();
  });

  it('shows a failed read with Retry, which reads it again', async () => {
    const getPublishing = vi
      .fn<ApiClient['getPublishing']>()
      .mockRejectedValueOnce(new ApiError('the store is away', 503))
      .mockResolvedValue(OWN_DOMAIN);
    renderTab(getPublishing);
    expect(await screen.findByText('the store is away')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('pages.example.com')).toBeInTheDocument();
  });

  it('keeps the content through a failed re-read and says it above', async () => {
    const getPublishing = vi
      .fn<ApiClient['getPublishing']>()
      .mockResolvedValueOnce(OWN_DOMAIN)
      .mockRejectedValue(new ApiError('the store is away', 503));
    renderTab(getPublishing);
    await screen.findByText('pages.example.com');
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh publishing: the store is away'),
    ).toBeInTheDocument();
    expect(screen.getByText('pages.example.com')).toBeInTheDocument();
  });
});
